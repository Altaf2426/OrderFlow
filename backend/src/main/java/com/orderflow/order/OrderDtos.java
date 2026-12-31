package com.orderflow.order;

import com.orderflow.payment.PaymentScenario;
import com.orderflow.payment.PaymentStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public final class OrderDtos {
    private OrderDtos() {}

    public record CheckoutRequest(@NotBlank @Size(max = 120) String shippingName,
                                  @NotBlank @Size(max = 500) String shippingAddress) {}

    /** scenario drives the SIMULATED gateway only. */
    public record PayRequest(@NotNull PaymentScenario scenario) {}

    public record AdminStatusChangeRequest(@NotNull OrderStatus status, @Size(max = 255) String note,
                                           OrderStatus expectedCurrentStatus) {}

    public record OrderItemResponse(Long productId, String sku, String name, BigDecimal unitPrice, int quantity, BigDecimal lineTotal) {}

    public record PaymentResponse(PaymentStatus status, int attempts, String failureReason, String providerReference, boolean simulated) {}

    public record StatusHistoryResponse(OrderStatus fromStatus, OrderStatus toStatus, String actor, String note, Instant changedAt) {}

    public record OrderSummaryResponse(Long id, String reference, OrderStatus status, BigDecimal totalAmount, int itemCount,
                                       String customerEmail, String customerName, Instant createdAt,
                                       boolean canPay, boolean canCancel) {}

    public record OrderDetailResponse(Long id, String reference, OrderStatus status, BigDecimal totalAmount,
                                      Instant createdAt, Instant updatedAt, Instant reservationExpiresAt,
                                      String customerEmail, String customerName, String shippingName, String shippingAddress,
                                      List<OrderItemResponse> items, PaymentResponse payment, List<StatusHistoryResponse> history,
                                      boolean canPay, boolean canCancel) {}
}
