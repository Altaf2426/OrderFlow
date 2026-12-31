package com.orderflow.order;

import com.orderflow.common.ApiException;
import com.orderflow.common.PageResponse;
import com.orderflow.common.Texts;
import com.orderflow.inventory.InventoryService;
import com.orderflow.order.OrderDtos.AdminStatusChangeRequest;
import com.orderflow.order.OrderDtos.OrderDetailResponse;
import com.orderflow.order.OrderDtos.OrderSummaryResponse;
import com.orderflow.order.OrderDtos.PayRequest;
import com.orderflow.payment.Payment;
import com.orderflow.payment.PaymentRepository;
import com.orderflow.payment.PaymentSimulator;
import com.orderflow.payment.PaymentStatus;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;

/**
 * All order state transitions. Every transition follows the same recipe:
 *   1. lock the order row (SELECT ... FOR UPDATE),  2. validate the current state,
 *   3. change stock / payment / status together,    4. append a history row  - all in one transaction.
 */
@Service
public class OrderService {
    private static final String CUSTOMER = "CUSTOMER";
    private static final String ADMIN = "ADMIN";
    private static final String SYSTEM = "SYSTEM";

    private final OrderRepository orders;
    private final OrderStatusHistoryRepository history;
    private final PaymentRepository payments;
    private final InventoryService inventory;
    private final PaymentSimulator simulator;

    public OrderService(OrderRepository orders, OrderStatusHistoryRepository history, PaymentRepository payments,
                        InventoryService inventory, PaymentSimulator simulator) {
        this.orders = orders; this.history = history; this.payments = payments;
        this.inventory = inventory; this.simulator = simulator;
    }

    // ---------------- reads ----------------

    @Transactional(readOnly = true)
    public PageResponse<OrderSummaryResponse> listForUser(Long userId, OrderStatus status, int page, int size) {
        Pageable pageable = PageRequest.of(Texts.clampPage(page), Texts.clampSize(size), Sort.by(Sort.Direction.DESC, "id"));
        var result = status == null ? orders.findByUserId(userId, pageable) : orders.findByUserIdAndStatus(userId, status, pageable);
        return PageResponse.of(result, OrderMapper::toSummary);
    }

    @Transactional(readOnly = true)
    public OrderDetailResponse getForUser(Long userId, Long orderId) {
        CustomerOrder o = orders.findByIdAndUserId(orderId, userId).orElseThrow(() -> ApiException.notFound("Order"));
        return detail(o);
    }

    @Transactional(readOnly = true)
    public PageResponse<OrderSummaryResponse> adminList(OrderStatus status, String q, int page, int size) {
        String term = Texts.likeTerm(q);
        Specification<CustomerOrder> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (status != null) predicates.add(cb.equal(root.get("status"), status));
            if (!term.isEmpty()) {
                String like = "%" + term + "%";
                predicates.add(cb.or(cb.like(cb.lower(root.<String>get("reference")), like),
                        cb.like(cb.lower(root.<String>get("customerEmail")), like)));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };
        Pageable pageable = PageRequest.of(Texts.clampPage(page), Texts.clampSize(size), Sort.by(Sort.Direction.DESC, "id"));
        return PageResponse.of(orders.findAll(spec, pageable), OrderMapper::toSummary);
    }

    @Transactional(readOnly = true)
    public OrderDetailResponse adminGet(Long orderId) {
        return detail(orders.findById(orderId).orElseThrow(() -> ApiException.notFound("Order")));
    }

    public OrderDetailResponse detail(CustomerOrder o) {
        return OrderMapper.toDetail(o, payments.findByOrderIdOrderByAttemptNoAsc(o.getId()),
                history.findByOrderIdOrderByIdAsc(o.getId()));
    }

    // ---------------- customer transitions ----------------

    /** Simulated payment. A decline is a normal business outcome (HTTP 200, payment.status=FAILED), not an HTTP error. */
    @Transactional
    public OrderDetailResponse pay(Long userId, Long orderId, PayRequest req) {
        CustomerOrder o = lockOwned(userId, orderId);
        if (!o.getStatus().isPayable()) {
            throw ApiException.conflict("INVALID_ORDER_STATE",
                    "This order is " + o.getStatus() + " and can no longer be paid.", Map.of("currentStatus", o.getStatus().name()));
        }
        PaymentSimulator.Outcome outcome = simulator.decide(req.scenario());
        int attempt = (int) payments.countByOrderId(o.getId()) + 1;
        payments.save(new Payment(o.getId(), attempt, outcome.approved() ? PaymentStatus.SUCCEEDED : PaymentStatus.FAILED,
                o.getTotalAmount(), outcome.failureReason(), outcome.providerReference()));

        if (outcome.approved()) {
            for (OrderItem item : sortedItems(o)) {
                inventory.consume(item.getProductId(), item.getQuantity(), o.getId());
            }
            o.setReservationExpiresAt(null);
            changeStatus(o, OrderStatus.PAID, CUSTOMER, userId, "Simulated payment approved");
        } else if (o.getStatus() == OrderStatus.PENDING_PAYMENT) {
            changeStatus(o, OrderStatus.PAYMENT_FAILED, CUSTOMER, userId, outcome.failureReason());
        }
        return detail(o);
    }

    @Transactional
    public OrderDetailResponse cancel(Long userId, Long orderId) {
        CustomerOrder o = lockOwned(userId, orderId);
        if (!o.getStatus().isCancellable()) {
            throw ApiException.conflict("INVALID_ORDER_STATE",
                    "This order is " + o.getStatus() + " and can no longer be cancelled.", Map.of("currentStatus", o.getStatus().name()));
        }
        cancelInternal(o, CUSTOMER, userId, "Cancelled by customer");
        return detail(o);
    }

    // ---------------- admin transitions ----------------

    @Transactional
    public OrderDetailResponse adminChangeStatus(Long orderId, AdminStatusChangeRequest req, Long adminId) {
        CustomerOrder o = orders.findByIdForUpdate(orderId).orElseThrow(() -> ApiException.notFound("Order"));
        if (req.expectedCurrentStatus() != null && req.expectedCurrentStatus() != o.getStatus()) {
            throw ApiException.conflict("STALE_ORDER_STATE",
                    "This order is now " + o.getStatus() + ". Reload it and try again.", Map.of("currentStatus", o.getStatus().name()));
        }
        if (!o.getStatus().canAdminTransitionTo(req.status())) {
            throw ApiException.conflict("INVALID_ORDER_STATE",
                    "An order that is " + o.getStatus() + " cannot move to " + req.status() + ".", Map.of("currentStatus", o.getStatus().name()));
        }
        String note = req.note() == null || req.note().isBlank() ? null : req.note().trim();
        if (req.status() == OrderStatus.CANCELLED) {
            cancelInternal(o, ADMIN, adminId, note == null ? "Cancelled by admin" : note);
        } else {
            changeStatus(o, req.status(), ADMIN, adminId, note);
        }
        return detail(o);
    }

    // ---------------- reservation expiry (called by the scheduled job) ----------------

    @Transactional(readOnly = true)
    public List<Long> findExpiredIds(Instant now, int limit) {
        return orders.findExpiredIds(EnumSet.of(OrderStatus.PENDING_PAYMENT, OrderStatus.PAYMENT_FAILED), now, PageRequest.of(0, limit));
    }

    /** Re-checks under a row lock, so a payment that lands at the last second wins over the sweeper. */
    @Transactional
    public boolean expireIfDue(Long orderId) {
        CustomerOrder o = orders.findByIdForUpdate(orderId).orElse(null);
        if (o == null || !o.getStatus().holdsReservation() || o.getReservationExpiresAt() == null
                || o.getReservationExpiresAt().isAfter(Instant.now())) {
            return false;
        }
        cancelInternal(o, SYSTEM, null, "Reservation expired before payment");
        return true;
    }

    // ---------------- internals ----------------

    private CustomerOrder lockOwned(Long userId, Long orderId) {
        CustomerOrder o = orders.findByIdForUpdate(orderId).orElseThrow(() -> ApiException.notFound("Order"));
        if (!o.getUserId().equals(userId)) {
            throw ApiException.notFound("Order");     // 404, not 403: do not reveal that someone else's order exists
        }
        return o;
    }

    private void cancelInternal(CustomerOrder o, String actor, Long actorId, String note) {
        OrderStatus from = o.getStatus();
        for (OrderItem item : sortedItems(o)) {
            if (from.holdsReservation()) {
                inventory.release(item.getProductId(), item.getQuantity(), o.getId(), note);
            } else if (from == OrderStatus.PAID) {
                inventory.restock(item.getProductId(), item.getQuantity(), o.getId(), "Paid order cancelled");
            }
        }
        if (from == OrderStatus.PAID) {
            payments.findTopByOrderIdAndStatusOrderByAttemptNoDesc(o.getId(), PaymentStatus.SUCCEEDED)
                    .ifPresent(p -> p.setStatus(PaymentStatus.REFUNDED));     // simulated refund
        }
        o.setReservationExpiresAt(null);
        changeStatus(o, OrderStatus.CANCELLED, actor, actorId, note);
    }

    private void changeStatus(CustomerOrder o, OrderStatus to, String actor, Long actorId, String note) {
        OrderStatus from = o.getStatus();
        o.setStatus(to);
        history.save(new OrderStatusHistory(o.getId(), from, to, actor, actorId, note));
    }

    /** Fixed lock order (by product id) so two transactions touching the same products cannot deadlock. */
    private List<OrderItem> sortedItems(CustomerOrder o) {
        List<OrderItem> sorted = new ArrayList<>(o.getItems());
        sorted.sort(Comparator.comparing(OrderItem::getProductId));
        return sorted;
    }
}
