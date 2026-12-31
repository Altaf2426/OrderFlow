package com.orderflow.order;

/**
 * Order lifecycle (the single source of truth for allowed transitions):
 *
 *   PENDING_PAYMENT --pay ok--> PAID --admin--> SHIPPED --admin--> DELIVERED
 *        |  ^                    |
 *   pay failed  retry            |
 *        v  |                    |
 *   PAYMENT_FAILED               |
 *   any of PENDING_PAYMENT / PAYMENT_FAILED / PAID --cancel--> CANCELLED
 */
public enum OrderStatus {
    PENDING_PAYMENT, PAYMENT_FAILED, PAID, SHIPPED, DELIVERED, CANCELLED;

    /** Stock is reserved but not yet deducted. */
    public boolean holdsReservation() { return this == PENDING_PAYMENT || this == PAYMENT_FAILED; }

    public boolean isPayable() { return holdsReservation(); }

    public boolean isCancellable() { return holdsReservation() || this == PAID; }

    /** Transitions an admin may request. PAID / PAYMENT_FAILED are produced only by the payment flow. */
    public boolean canAdminTransitionTo(OrderStatus target) {
        return switch (this) {
            case PENDING_PAYMENT, PAYMENT_FAILED -> target == CANCELLED;
            case PAID -> target == SHIPPED || target == CANCELLED;
            case SHIPPED -> target == DELIVERED;
            case DELIVERED, CANCELLED -> false;
        };
    }
}
