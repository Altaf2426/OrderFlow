package com.orderflow.cart;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.util.List;

public final class CartDtos {
    private CartDtos() {}

    public enum CartIssue { PRODUCT_UNAVAILABLE, OUT_OF_STOCK, INSUFFICIENT_STOCK }

    public record AddCartItemRequest(@NotNull Long productId, @NotNull @Min(1) @Max(99) Integer quantity) {}

    public record UpdateCartItemRequest(@NotNull @Min(1) @Max(99) Integer quantity) {}

    public record CartItemResponse(Long productId, String sku, String name, BigDecimal unitPrice, int quantity,
                                   BigDecimal lineTotal, int availableQuantity, boolean active, CartIssue issue) {}

    /** estimatedTotal is informational only: the authoritative total is computed by the server at checkout. */
    public record CartResponse(List<CartItemResponse> items, int totalQuantity, BigDecimal estimatedTotal, boolean hasIssues) {}
}
