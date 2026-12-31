package com.orderflow.order;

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
@Table(name = "order_status_history")
public class OrderStatusHistory {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "order_id", nullable = false)
    private Long orderId;
    @Enumerated(EnumType.STRING) @Column(name = "from_status")
    private OrderStatus fromStatus;
    @Enumerated(EnumType.STRING) @Column(name = "to_status", nullable = false)
    private OrderStatus toStatus;
    /** CUSTOMER, ADMIN or SYSTEM. */
    @Column(nullable = false)
    private String actor;
    @Column(name = "actor_user_id")
    private Long actorUserId;
    private String note;
    @Column(name = "changed_at", nullable = false, updatable = false)
    private Instant changedAt = Instant.now();

    protected OrderStatusHistory() {}

    public OrderStatusHistory(Long orderId, OrderStatus from, OrderStatus to, String actor, Long actorUserId, String note) {
        this.orderId = orderId; this.fromStatus = from; this.toStatus = to;
        this.actor = actor; this.actorUserId = actorUserId; this.note = note;
    }

    public OrderStatus getFromStatus() { return fromStatus; }
    public OrderStatus getToStatus() { return toStatus; }
    public String getActor() { return actor; }
    public String getNote() { return note; }
    public Instant getChangedAt() { return changedAt; }
}
