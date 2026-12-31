package com.orderflow.order;

import com.orderflow.common.PageResponse;
import com.orderflow.order.OrderDtos.AdminStatusChangeRequest;
import com.orderflow.order.OrderDtos.OrderDetailResponse;
import com.orderflow.order.OrderDtos.OrderSummaryResponse;
import com.orderflow.security.AuthUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/orders")
@Tag(name = "Admin - Orders")
public class AdminOrderController {
    private final OrderService service;

    public AdminOrderController(OrderService service) { this.service = service; }

    @GetMapping
    @Operation(summary = "All orders; q matches order reference or customer email")
    public PageResponse<OrderSummaryResponse> list(@RequestParam(required = false) OrderStatus status,
                                                   @RequestParam(required = false) String q,
                                                   @RequestParam(defaultValue = "0") int page,
                                                   @RequestParam(defaultValue = "${orderflow.shop.admin-page-size}") int size) {
        return service.adminList(status, q, page, size);
    }

    @GetMapping("/{id}")
    public OrderDetailResponse get(@PathVariable Long id) { return service.adminGet(id); }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Ship, deliver or cancel an order",
            description = "Allowed: PAID->SHIPPED, SHIPPED->DELIVERED, PENDING_PAYMENT|PAYMENT_FAILED|PAID->CANCELLED. "
                    + "Send expectedCurrentStatus to get 409 STALE_ORDER_STATE if someone else changed the order first.")
    public OrderDetailResponse changeStatus(@PathVariable Long id, @Valid @RequestBody AdminStatusChangeRequest request,
                                            @AuthenticationPrincipal AuthUser user) {
        return service.adminChangeStatus(id, request, user.id());
    }
}
