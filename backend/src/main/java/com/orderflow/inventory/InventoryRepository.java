package com.orderflow.inventory;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InventoryRepository extends JpaRepository<Inventory, Long> {

    @Modifying(flushAutomatically = true)
    @Query("update Inventory i set i.reserved = i.reserved + :qty "
            + "where i.productId = :pid and (i.onHand - i.reserved) >= :qty")
    int reserve(@Param("pid") Long productId, @Param("qty") int qty);

    @Modifying(flushAutomatically = true)
    @Query("update Inventory i set i.reserved = i.reserved - :qty "
            + "where i.productId = :pid and i.reserved >= :qty")
    int release(@Param("pid") Long productId, @Param("qty") int qty);

    @Modifying(flushAutomatically = true)
    @Query("update Inventory i set i.onHand = i.onHand - :qty, i.reserved = i.reserved - :qty "
            + "where i.productId = :pid and i.reserved >= :qty and i.onHand >= :qty")
    int consume(@Param("pid") Long productId, @Param("qty") int qty);

    @Modifying(flushAutomatically = true)
    @Query("update Inventory i set i.onHand = i.onHand + :qty where i.productId = :pid")
    int restock(@Param("pid") Long productId, @Param("qty") int qty);

    /** Signed adjustment that may never push on-hand below what is already reserved. */
    @Modifying(flushAutomatically = true)
    @Query("update Inventory i set i.onHand = i.onHand + :delta "
            + "where i.productId = :pid and (i.onHand + :delta) >= i.reserved")
    int adjust(@Param("pid") Long productId, @Param("delta") int delta);

    @Query("select (i.onHand - i.reserved) from Inventory i where i.productId = :pid")
    Integer findAvailable(@Param("pid") Long productId);
}
