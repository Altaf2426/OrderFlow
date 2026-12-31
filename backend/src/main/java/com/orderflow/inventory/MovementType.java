package com.orderflow.inventory;

public enum MovementType {
    /** Admin changed on-hand stock (signed quantity). */
    ADJUSTMENT,
    /** Checkout reserved stock for an order. */
    RESERVED,
    /** A reservation was released (cancel / expiry). */
    RELEASED,
    /** Payment succeeded: reservation became a real stock deduction. */
    CONSUMED,
    /** A paid order was cancelled and its units returned to on-hand stock. */
    RESTOCKED
}
