package com.orderflow.inventory;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Stock levels for one product. available = onHand - reserved. Mutated only through InventoryRepository's atomic updates. */
@Entity
@Table(name = "inventory")
public class Inventory {
    @Id
    @Column(name = "product_id")
    private Long productId;
    @Column(name = "on_hand", nullable = false)
    private Integer onHand;
    @Column(nullable = false)
    private Integer reserved;

    protected Inventory() {}

    public Inventory(Long productId, int onHand, int reserved) {
        this.productId = productId; this.onHand = onHand; this.reserved = reserved;
    }

    public Long getProductId() { return productId; }
    public Integer getOnHand() { return onHand; }
    public Integer getReserved() { return reserved; }
}
