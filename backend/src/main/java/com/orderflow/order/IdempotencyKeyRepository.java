package com.orderflow.order;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface IdempotencyKeyRepository extends JpaRepository<IdempotencyKey, Long> {

    /**
     * Claims the key. If another transaction is inserting the same (user, key) right now, PostgreSQL makes this
     * statement WAIT for that transaction to finish, then returns 0 if it committed (or inserts if it rolled back).
     * That wait is what serialises concurrent duplicate requests.
     */
    @Modifying
    @Query(value = "insert into idempotency_keys (user_id, idem_key, request_hash, created_at) "
            + "values (:uid, :key, :hash, now()) on conflict (user_id, idem_key) do nothing", nativeQuery = true)
    int insertIfAbsent(@Param("uid") Long userId, @Param("key") String key, @Param("hash") String hash);

    Optional<IdempotencyKey> findByUserIdAndIdemKey(Long userId, String idemKey);
}
