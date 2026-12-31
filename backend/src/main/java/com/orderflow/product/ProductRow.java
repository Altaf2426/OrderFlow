package com.orderflow.product;

import java.math.BigDecimal;
import java.time.Instant;

/** Read model: a product joined with its stock levels in a single query (no N+1). Built by JPQL constructor expression. */
public record ProductRow(Long id, String sku, String name, String description, String category, BigDecimal price,
                         Boolean active, Instant createdAt, Integer onHand, Integer reserved, Long version) {
    public int available() { return onHand - reserved; }
}
