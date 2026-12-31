package com.orderflow.order;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.annotations.BatchSize;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/** Named CustomerOrder (table "orders") because ORDER is a reserved word in JPQL/SQL. */
@Entity
@Table(name = "orders")
public class CustomerOrder {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, unique = true, updatable = false)
    private String reference;
    @Column(name = "user_id", nullable = false, updatable = false)
    private Long userId;
    @Column(name = "customer_email", nullable = false)
    private String customerEmail;
    @Column(name = "customer_name", nullable = false)
    private String customerName;
    @Column(name = "shipping_name", nullable = false)
    private String shippingName;
    @Column(name = "shipping_address", nullable = false)
    private String shippingAddress;
    @Enumerated(EnumType.STRING) @Column(nullable = false)
    private OrderStatus status;
    @Column(name = "total_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal totalAmount;
    @Column(name = "reservation_expires_at")
    private Instant reservationExpiresAt;
    /** Optimistic lock - a safety net on top of the explicit row lock taken by state transitions. */
    @Version
    private Long version;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    /** @BatchSize loads items for a whole page of orders in one query instead of one per order (N+1). */
    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL, orphanRemoval = true)
    @BatchSize(size = 50)
    private List<OrderItem> items = new ArrayList<>();

    protected CustomerOrder() {}

    public CustomerOrder(String reference, Long userId, String customerEmail, String customerName,
                         String shippingName, String shippingAddress, Instant reservationExpiresAt) {
        this.reference = reference; this.userId = userId; this.customerEmail = customerEmail;
        this.customerName = customerName; this.shippingName = shippingName; this.shippingAddress = shippingAddress;
        this.reservationExpiresAt = reservationExpiresAt;
        this.status = OrderStatus.PENDING_PAYMENT;
        this.totalAmount = BigDecimal.ZERO;
    }

    @PreUpdate
    void touch() { this.updatedAt = Instant.now(); }

    public void addItem(OrderItem item) {
        item.setOrder(this);
        items.add(item);
        totalAmount = totalAmount.add(item.getLineTotal());
    }

    public Long getId() { return id; }
    public String getReference() { return reference; }
    public Long getUserId() { return userId; }
    public String getCustomerEmail() { return customerEmail; }
    public String getCustomerName() { return customerName; }
    public String getShippingName() { return shippingName; }
    public String getShippingAddress() { return shippingAddress; }
    public OrderStatus getStatus() { return status; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public Instant getReservationExpiresAt() { return reservationExpiresAt; }
    public Long getVersion() { return version; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public List<OrderItem> getItems() { return items; }

    public void setStatus(OrderStatus status) { this.status = status; }
    public void setReservationExpiresAt(Instant at) { this.reservationExpiresAt = at; }
}
