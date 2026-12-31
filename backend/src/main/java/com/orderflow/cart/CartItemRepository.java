package com.orderflow.cart;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface CartItemRepository extends JpaRepository<CartItem, Long> {

    List<CartItem> findByUserIdOrderByIdAsc(Long userId);

    /** Sorted by product id so checkout always touches inventory rows in the same order (deadlock avoidance). */
    List<CartItem> findByUserIdOrderByProductIdAsc(Long userId);

    @Query("select c.quantity from CartItem c where c.userId = :uid and c.productId = :pid")
    Optional<Integer> findQuantity(@Param("uid") Long userId, @Param("pid") Long productId);

    /** Atomic upsert: two simultaneous "add" clicks cannot violate the unique constraint or lose an increment. */
    @Modifying
    @Query(value = "insert into cart_items (user_id, product_id, quantity, created_at, updated_at) "
            + "values (:uid, :pid, :qty, now(), now()) "
            + "on conflict (user_id, product_id) do update "
            + "set quantity = least(cart_items.quantity + :qty, 99), updated_at = now()", nativeQuery = true)
    int addOrIncrement(@Param("uid") Long userId, @Param("pid") Long productId, @Param("qty") int qty);

    @Modifying
    @Query("update CartItem c set c.quantity = :qty, c.updatedAt = :now where c.userId = :uid and c.productId = :pid")
    int setQuantity(@Param("uid") Long userId, @Param("pid") Long productId, @Param("qty") int qty, @Param("now") Instant now);

    @Modifying
    @Query("delete from CartItem c where c.userId = :uid and c.productId = :pid")
    int deleteLine(@Param("uid") Long userId, @Param("pid") Long productId);

    @Modifying
    @Query("delete from CartItem c where c.userId = :uid")
    int deleteAllForUser(@Param("uid") Long userId);
}
