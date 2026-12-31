package com.orderflow.cart;

import com.orderflow.cart.CartDtos.AddCartItemRequest;
import com.orderflow.cart.CartDtos.CartIssue;
import com.orderflow.cart.CartDtos.CartItemResponse;
import com.orderflow.cart.CartDtos.CartResponse;
import com.orderflow.cart.CartDtos.UpdateCartItemRequest;
import com.orderflow.common.ApiException;
import com.orderflow.product.ProductRepository;
import com.orderflow.product.ProductRow;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class CartService {
    public static final int MAX_LINE_QUANTITY = 99;

    private final CartItemRepository items;
    private final ProductRepository products;

    public CartService(CartItemRepository items, ProductRepository products) {
        this.items = items; this.products = products;
    }

    @Transactional(readOnly = true)
    public CartResponse getCart(Long userId) {
        List<CartItem> lines = items.findByUserIdOrderByIdAsc(userId);
        Map<Long, ProductRow> rows = lines.isEmpty() ? Map.of()
                : products.findRowsByIds(lines.stream().map(CartItem::getProductId).toList()).stream()
                        .collect(Collectors.toMap(ProductRow::id, Function.identity()));
        List<CartItemResponse> responses = lines.stream().map(l -> toLine(l, rows.get(l.getProductId()))).toList();
        BigDecimal total = responses.stream().map(CartItemResponse::lineTotal).reduce(BigDecimal.ZERO, BigDecimal::add);
        int units = responses.stream().mapToInt(CartItemResponse::quantity).sum();
        boolean issues = responses.stream().anyMatch(r -> r.issue() != null);
        return new CartResponse(responses, units, total, issues);
    }

    @Transactional
    public CartResponse add(Long userId, AddCartItemRequest req) {
        ProductRow row = requireActive(req.productId());
        int existing = items.findQuantity(userId, req.productId()).orElse(0);
        validateQuantity(row, existing + req.quantity());
        items.addOrIncrement(userId, req.productId(), req.quantity());
        return getCart(userId);
    }

    @Transactional
    public CartResponse setQuantity(Long userId, Long productId, UpdateCartItemRequest req) {
        ProductRow row = requireActive(productId);
        validateQuantity(row, req.quantity());
        if (items.setQuantity(userId, productId, req.quantity(), Instant.now()) == 0) {
            throw ApiException.notFound("Cart item");
        }
        return getCart(userId);
    }

    @Transactional
    public CartResponse remove(Long userId, Long productId) {
        items.deleteLine(userId, productId);      // idempotent: removing a missing line is not an error
        return getCart(userId);
    }

    @Transactional
    public CartResponse clear(Long userId) {
        items.deleteAllForUser(userId);
        return getCart(userId);
    }

    private ProductRow requireActive(Long productId) {
        ProductRow row = products.findRowById(productId).orElseThrow(() -> ApiException.notFound("Product"));
        if (!row.active()) {
            throw ApiException.conflict("PRODUCT_UNAVAILABLE", "'" + row.name() + "' is no longer available.");
        }
        return row;
    }

    private void validateQuantity(ProductRow row, int target) {
        if (target > MAX_LINE_QUANTITY) {
            throw ApiException.conflict("QUANTITY_LIMIT", "You can order at most " + MAX_LINE_QUANTITY + " units of one product.");
        }
        if (target > row.available()) {
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("productId", row.id());
            details.put("name", row.name());
            details.put("requested", target);
            details.put("available", Math.max(0, row.available()));
            throw ApiException.conflict("INSUFFICIENT_STOCK",
                    "Only " + Math.max(0, row.available()) + " unit(s) of '" + row.name() + "' are available.", details);
        }
    }

    private CartItemResponse toLine(CartItem line, ProductRow row) {
        int available = Math.max(0, row.available());
        CartIssue issue = null;
        if (!row.active()) issue = CartIssue.PRODUCT_UNAVAILABLE;
        else if (available == 0) issue = CartIssue.OUT_OF_STOCK;
        else if (line.getQuantity() > available) issue = CartIssue.INSUFFICIENT_STOCK;
        BigDecimal lineTotal = row.price().multiply(BigDecimal.valueOf(line.getQuantity()));
        return new CartItemResponse(row.id(), row.sku(), row.name(), row.price(), line.getQuantity(), lineTotal,
                available, row.active(), issue);
    }
}
