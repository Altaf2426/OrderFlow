package com.orderflow.order;

import com.orderflow.order.OrderDtos.OrderDetailResponse;
import com.orderflow.order.OrderDtos.OrderItemResponse;
import com.orderflow.order.OrderDtos.OrderSummaryResponse;
import com.orderflow.order.OrderDtos.PaymentResponse;
import com.orderflow.order.OrderDtos.StatusHistoryResponse;
import com.orderflow.payment.Payment;

import java.util.List;

/** Entity -> DTO mapping. Must be called inside a transaction (items are lazy). */
public final class OrderMapper {
    private OrderMapper() {}

    public static OrderSummaryResponse toSummary(CustomerOrder o) {
        int units = o.getItems().stream().mapToInt(OrderItem::getQuantity).sum();
        return new OrderSummaryResponse(o.getId(), o.getReference(), o.getStatus(), o.getTotalAmount(), units,
                o.getCustomerEmail(), o.getCustomerName(), o.getCreatedAt(),
                o.getStatus().isPayable(), o.getStatus().isCancellable());
    }

    public static OrderDetailResponse toDetail(CustomerOrder o, List<Payment> payments, List<OrderStatusHistory> history) {
        List<OrderItemResponse> items = o.getItems().stream()
                .map(i -> new OrderItemResponse(i.getProductId(), i.getSku(), i.getProductName(), i.getUnitPrice(),
                        i.getQuantity(), i.getLineTotal()))
                .toList();
        PaymentResponse payment = null;
        if (!payments.isEmpty()) {
            Payment latest = payments.get(payments.size() - 1);
            payment = new PaymentResponse(latest.getStatus(), payments.size(), latest.getFailureReason(),
                    latest.getProviderReference(), true);
        }
        List<StatusHistoryResponse> hist = history.stream()
                .map(h -> new StatusHistoryResponse(h.getFromStatus(), h.getToStatus(), h.getActor(), h.getNote(), h.getChangedAt()))
                .toList();
        return new OrderDetailResponse(o.getId(), o.getReference(), o.getStatus(), o.getTotalAmount(), o.getCreatedAt(),
                o.getUpdatedAt(), o.getReservationExpiresAt(), o.getCustomerEmail(), o.getCustomerName(),
                o.getShippingName(), o.getShippingAddress(), items, payment, hist,
                o.getStatus().isPayable(), o.getStatus().isCancellable());
    }
}
