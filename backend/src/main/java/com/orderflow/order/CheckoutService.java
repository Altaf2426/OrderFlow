package com.orderflow.order;

import com.orderflow.cart.CartItem;
import com.orderflow.cart.CartItemRepository;
import com.orderflow.common.ApiException;
import com.orderflow.common.Texts;
import com.orderflow.config.AppProperties;
import com.orderflow.inventory.InventoryService;
import com.orderflow.order.OrderDtos.CheckoutRequest;
import com.orderflow.order.OrderDtos.OrderDetailResponse;
import com.orderflow.product.ProductRepository;
import com.orderflow.product.ProductRow;
import com.orderflow.security.AuthUser;
import com.orderflow.user.User;
import com.orderflow.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class CheckoutService {
    public record Result(OrderDetailResponse order, boolean replayed) {}

    private static final String REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final CartItemRepository cart;
    private final ProductRepository products;
    private final OrderRepository orders;
    private final OrderStatusHistoryRepository history;
    private final IdempotencyKeyRepository idempotency;
    private final InventoryService inventory;
    private final UserRepository users;
    private final OrderService orderService;
    private final AppProperties props;

    public CheckoutService(CartItemRepository cart, ProductRepository products, OrderRepository orders,
                           OrderStatusHistoryRepository history, IdempotencyKeyRepository idempotency,
                           InventoryService inventory, UserRepository users, OrderService orderService, AppProperties props) {
        this.cart = cart; this.products = products; this.orders = orders; this.history = history;
        this.idempotency = idempotency; this.inventory = inventory; this.users = users;
        this.orderService = orderService; this.props = props;
    }

    /**
     * One transaction does everything: claim idempotency key, validate cart, reserve stock, create the order,
     * empty the cart. Any failure rolls ALL of it back - including the idempotency claim - so a failed attempt
     * can be retried with the same key once the cause (e.g. stock) is fixed.
     */
    @Transactional
    public Result checkout(AuthUser user, String idempotencyKey, CheckoutRequest req) {
        String shippingName = req.shippingName().trim();
        String shippingAddress = req.shippingAddress().trim();
        // The cart is server state, not part of the request, so the fingerprint covers only what the client sends.
        String hash = Texts.sha256Hex(shippingName + "\n" + shippingAddress);

        // 1. Claim the key (see IdempotencyKeyRepository.insertIfAbsent for the concurrency story).
        if (idempotency.insertIfAbsent(user.id(), idempotencyKey, hash) == 0) {
            IdempotencyKey existing = idempotency.findByUserIdAndIdemKey(user.id(), idempotencyKey)
                    .orElseThrow(() -> ApiException.conflict("IDEMPOTENCY_IN_PROGRESS", "A request with this key is still being processed."));
            if (!existing.getRequestHash().equals(hash)) {
                throw ApiException.unprocessable("IDEMPOTENCY_KEY_REUSED",
                        "This Idempotency-Key was already used with different checkout details.");
            }
            if (existing.getOrderId() == null) {
                throw ApiException.conflict("IDEMPOTENCY_IN_PROGRESS", "A request with this key is still being processed.");
            }
            return new Result(orderService.getForUser(user.id(), existing.getOrderId()), true);
        }
        IdempotencyKey claim = idempotency.findByUserIdAndIdemKey(user.id(), idempotencyKey).orElseThrow();

        // 2. Load and validate the cart.
        List<CartItem> lines = cart.findByUserIdOrderByProductIdAsc(user.id());
        if (lines.isEmpty()) {
            throw ApiException.unprocessable("CART_EMPTY", "Your cart is empty.");
        }
        Map<Long, ProductRow> rows = products.findRowsByIds(lines.stream().map(CartItem::getProductId).toList()).stream()
                .collect(Collectors.toMap(ProductRow::id, Function.identity()));
        List<Map<String, Object>> problems = new ArrayList<>();
        for (CartItem line : lines) {
            ProductRow row = rows.get(line.getProductId());
            if (row == null || !row.active()) {
                problems.add(problem(line.getProductId(), row == null ? "Unknown product" : row.name(),
                        line.getQuantity(), 0, "PRODUCT_UNAVAILABLE"));
            }
        }
        if (!problems.isEmpty()) {
            throw ApiException.conflict("PRODUCT_UNAVAILABLE",
                    "Some products in your cart are no longer available. Remove them and try again.", Map.of("items", problems));
        }

        // 3. Create the order (gets its id), then reserve stock line by line in product-id order.
        User account = users.findById(user.id()).orElseThrow();
        Instant expires = Instant.now().plus(Duration.ofMinutes(props.reservation().ttlMinutes()));
        CustomerOrder order = new CustomerOrder(newReference(), user.id(), account.getEmail(), account.getFullName(),
                shippingName, shippingAddress, expires);
        for (CartItem line : lines) {
            ProductRow row = rows.get(line.getProductId());
            order.addItem(new OrderItem(row.id(), row.sku(), row.name(), row.price(), line.getQuantity()));
        }
        order = orders.save(order);

        for (CartItem line : lines) {
            if (!inventory.tryReserve(line.getProductId(), line.getQuantity(), order.getId())) {
                ProductRow row = rows.get(line.getProductId());
                problems.add(problem(row.id(), row.name(), line.getQuantity(), inventory.available(row.id()), "INSUFFICIENT_STOCK"));
            }
        }
        if (!problems.isEmpty()) {
            // Throwing rolls back the order row AND every reservation made above.
            throw ApiException.conflict("INSUFFICIENT_STOCK",
                    "Some items are no longer available in the requested quantity. Review your cart and try again.",
                    Map.of("items", problems));
        }

        // 4. Finish.
        history.save(new OrderStatusHistory(order.getId(), null, OrderStatus.PENDING_PAYMENT, "CUSTOMER", user.id(),
                "Order placed; stock reserved"));
        cart.deleteAllForUser(user.id());
        claim.setOrderId(order.getId());
        return new Result(orderService.detail(order), false);
    }

    private static Map<String, Object> problem(Long productId, String name, int requested, int available, String reason) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("productId", productId);
        m.put("name", name);
        m.put("requested", requested);
        m.put("available", available);
        m.put("reason", reason);
        return m;
    }

    private static String newReference() {
        StringBuilder sb = new StringBuilder("OF-").append(LocalDate.now(ZoneOffset.UTC).format(DateTimeFormatter.BASIC_ISO_DATE)).append('-');
        for (int i = 0; i < 6; i++) sb.append(REF_ALPHABET.charAt(RANDOM.nextInt(REF_ALPHABET.length())));
        return sb.toString();
    }
}
