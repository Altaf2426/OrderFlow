package com.orderflow.product;

import com.orderflow.inventory.InventoryMovement;
import com.orderflow.inventory.MovementType;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;

public final class ProductDtos {
    private ProductDtos() {}

    /** Customer-facing view. Does not expose raw on-hand / reserved numbers. */
    public record ProductResponse(Long id, String sku, String name, String description, String category,
                                  BigDecimal price, boolean active, int availableQuantity,
                                  Availability availability, Instant createdAt) {}

    /** Admin view: adds stock internals and the optimistic-lock version. */
    public record AdminProductResponse(Long id, String sku, String name, String description, String category,
                                       BigDecimal price, boolean active, int onHandQuantity, int reservedQuantity,
                                       int availableQuantity, Availability availability, Long version,
                                       Instant createdAt) {}

    public record ProductUpsertRequest(
            @NotBlank @Size(max = 40) @Pattern(regexp = "^[A-Za-z0-9._-]+$", message = "SKU may contain letters, digits, '.', '_' and '-'") String sku,
            @NotBlank @Size(max = 150) String name,
            @Size(max = 4000) String description,
            @NotBlank @Size(max = 60) String category,
            @NotNull @DecimalMin(value = "0.01", message = "Price must be at least 0.01") @Digits(integer = 10, fraction = 2) BigDecimal price,
            @Min(0) @Max(1000000) Integer initialStock,
            Long version) {}

    public record StockAdjustmentRequest(
            @NotNull @Min(-1000000) @Max(1000000) Integer delta,
            @NotBlank @Size(max = 255) String reason) {}

    public record MovementResponse(Long id, MovementType type, int quantity, String reason, Long orderId,
                                   Long actorUserId, Instant createdAt) {
        public static MovementResponse from(InventoryMovement m) {
            return new MovementResponse(m.getId(), m.getType(), m.getQuantity(), m.getReason(), m.getOrderId(),
                    m.getActorUserId(), m.getCreatedAt());
        }
    }
}
