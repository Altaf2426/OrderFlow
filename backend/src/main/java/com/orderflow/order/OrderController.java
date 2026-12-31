package com.orderflow.order;

import com.orderflow.common.PageResponse;
import com.orderflow.order.OrderDtos.OrderDetailResponse;
import com.orderflow.order.OrderDtos.OrderSummaryResponse;
import com.orderflow.order.OrderDtos.PayRequest;
import com.orderflow.security.AuthUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** A customer can only ever see and act on their own orders (other users' orders answer 404). */
@RestController
@RequestMapping("/api/orders")
@Tag(name = "Orders & payment")
public class OrderController {
    private final OrderService service;

    public OrderController(OrderService service) { this.service = service; }

    @GetMapping
    @Operation(summary = "My orders, newest first (optional status filter)")
    public PageResponse<OrderSummaryResponse> list(@AuthenticationPrincipal AuthUser user,
                                                   @RequestParam(required = false) OrderStatus status,
                                                   @RequestParam(defaultValue = "0") int page,
                                                   @RequestParam(defaultValue = "${orderflow.shop.orders-page-size}") int size) {
        return service.listForUser(user.id(), status, page, size);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Order details with item snapshots, payment summary and status history")
    public OrderDetailResponse get(@AuthenticationPrincipal AuthUser user, @PathVariable Long id) {
        return service.getForUser(user.id(), id);
    }

    @PostMapping("/{id}/pay")
    @Operation(summary = "Run a SIMULATED payment attempt",
            description = "200 with payment.status=SUCCEEDED (order PAID) or FAILED (order PAYMENT_FAILED, retry allowed). 409 if the order is not payable.")
    public OrderDetailResponse pay(@AuthenticationPrincipal AuthUser user, @PathVariable Long id, @Valid @RequestBody PayRequest request) {
        return service.pay(user.id(), id, request);
    }

    @PostMapping("/{id}/cancel")
    @Operation(summary = "Cancel an order (only while canCancel is true)")
    public OrderDetailResponse cancel(@AuthenticationPrincipal AuthUser user, @PathVariable Long id) {
        return service.cancel(user.id(), id);
    }
}
