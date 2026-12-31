package com.orderflow.inventory;

import com.orderflow.common.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The only place stock is changed. Every method requires an existing transaction (MANDATORY) so a stock
 * change can never be committed without the business operation that caused it - and is rolled back with it.
 */
@Service
@Transactional(propagation = Propagation.MANDATORY)
public class InventoryService {
    private final InventoryRepository inventory;
    private final InventoryMovementRepository movements;

    public InventoryService(InventoryRepository inventory, InventoryMovementRepository movements) {
        this.inventory = inventory; this.movements = movements;
    }

    /** @return false when there is not enough available stock (nothing is changed in that case). */
    public boolean tryReserve(Long productId, int qty, Long orderId) {
        if (inventory.reserve(productId, qty) == 0) return false;
        log(productId, MovementType.RESERVED, qty, "Reserved for order", orderId, null);
        return true;
    }

    public void release(Long productId, int qty, Long orderId, String reason) {
        requireChanged(inventory.release(productId, qty), "release", productId);
        log(productId, MovementType.RELEASED, qty, reason, orderId, null);
    }

    public void consume(Long productId, int qty, Long orderId) {
        requireChanged(inventory.consume(productId, qty), "consume", productId);
        log(productId, MovementType.CONSUMED, qty, "Payment succeeded", orderId, null);
    }

    public void restock(Long productId, int qty, Long orderId, String reason) {
        requireChanged(inventory.restock(productId, qty), "restock", productId);
        log(productId, MovementType.RESTOCKED, qty, reason, orderId, null);
    }

    public void adjust(Long productId, int delta, String reason, Long actorUserId) {
        if (delta == 0) {
            throw ApiException.badRequest("INVALID_ADJUSTMENT", "Adjustment must not be zero.");
        }
        if (inventory.adjust(productId, delta) == 0) {
            throw ApiException.conflict("STOCK_BELOW_RESERVED",
                    "On-hand stock cannot drop below the quantity already reserved by open orders.");
        }
        log(productId, MovementType.ADJUSTMENT, delta, reason, null, actorUserId);
    }

    public void recordInitialStock(Long productId, int qty, Long actorUserId) {
        if (qty > 0) log(productId, MovementType.ADJUSTMENT, qty, "Initial stock", null, actorUserId);
    }

    public int available(Long productId) {
        Integer v = inventory.findAvailable(productId);
        return v == null ? 0 : v;
    }

    private void log(Long productId, MovementType type, int qty, String reason, Long orderId, Long actorId) {
        movements.save(new InventoryMovement(productId, type, qty, reason, orderId, actorId));
    }

    private void requireChanged(int rows, String op, Long productId) {
        if (rows == 0) {
            // Would mean our bookkeeping is inconsistent. Fail loudly and roll everything back.
            throw new IllegalStateException("Inventory " + op + " affected no rows for product " + productId);
        }
    }
}
