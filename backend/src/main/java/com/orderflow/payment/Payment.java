package com.orderflow.payment;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;

/** One row per simulated payment attempt (retries after a failure create new attempts). */
@Entity
@Table(name = "payments")
public class Payment {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "order_id", nullable = false)
    private Long orderId;
    @Column(name = "attempt_no", nullable = false)
    private Integer attemptNo;
    @Enumerated(EnumType.STRING) @Column(nullable = false)
    private PaymentStatus status;
    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;
    @Column(name = "failure_reason")
    private String failureReason;
    @Column(name = "provider_reference")
    private String providerReference;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected Payment() {}

    public Payment(Long orderId, int attemptNo, PaymentStatus status, BigDecimal amount, String failureReason, String providerReference) {
        this.orderId = orderId; this.attemptNo = attemptNo; this.status = status; this.amount = amount;
        this.failureReason = failureReason; this.providerReference = providerReference;
    }

    @PreUpdate
    void touch() { this.updatedAt = Instant.now(); }

    public Long getId() { return id; }
    public Long getOrderId() { return orderId; }
    public Integer getAttemptNo() { return attemptNo; }
    public PaymentStatus getStatus() { return status; }
    public BigDecimal getAmount() { return amount; }
    public String getFailureReason() { return failureReason; }
    public String getProviderReference() { return providerReference; }
    public Instant getCreatedAt() { return createdAt; }

    public void setStatus(PaymentStatus status) { this.status = status; }
}
