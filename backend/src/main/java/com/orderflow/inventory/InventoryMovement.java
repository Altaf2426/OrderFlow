package com.orderflow.inventory;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "inventory_movements")
public class InventoryMovement {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "product_id", nullable = false)
    private Long productId;
    @Enumerated(EnumType.STRING) @Column(nullable = false)
    private MovementType type;
    @Column(nullable = false)
    private Integer quantity;
    private String reason;
    @Column(name = "order_id")
    private Long orderId;
    @Column(name = "actor_user_id")
    private Long actorUserId;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected InventoryMovement() {}

    public InventoryMovement(Long productId, MovementType type, int quantity, String reason, Long orderId, Long actorUserId) {
        this.productId = productId; this.type = type; this.quantity = quantity;
        this.reason = reason; this.orderId = orderId; this.actorUserId = actorUserId;
    }

    public Long getId() { return id; }
    public Long getProductId() { return productId; }
    public MovementType getType() { return type; }
    public Integer getQuantity() { return quantity; }
    public String getReason() { return reason; }
    public Long getOrderId() { return orderId; }
    public Long getActorUserId() { return actorUserId; }
    public Instant getCreatedAt() { return createdAt; }
}
