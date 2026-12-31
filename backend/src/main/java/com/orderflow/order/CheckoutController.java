package com.orderflow.order;

import com.orderflow.common.ApiException;
import com.orderflow.order.OrderDtos.CheckoutRequest;
import com.orderflow.order.OrderDtos.OrderDetailResponse;
import com.orderflow.security.AuthUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/checkout")
@Tag(name = "Checkout")
public class CheckoutController {
    private static final Pattern KEY_FORMAT = Pattern.compile("^[A-Za-z0-9_-]{8,100}$");

    private final CheckoutService service;

    public CheckoutController(CheckoutService service) { this.service = service; }

    @PostMapping
    @Operation(summary = "Turn the server-side cart into an order and reserve stock (idempotent)",
            description = "201 = new order. 200 + header 'Idempotent-Replay: true' = same key seen before; the original order is returned. "
                    + "409 INSUFFICIENT_STOCK / PRODUCT_UNAVAILABLE carry details.items. 422 CART_EMPTY / IDEMPOTENCY_KEY_REUSED.")
    public ResponseEntity<OrderDetailResponse> checkout(
            @AuthenticationPrincipal AuthUser user,
            @Parameter(description = "Client-generated unique key (8-100 chars: letters, digits, '_' or '-'), one per logical checkout attempt")
            @RequestHeader("Idempotency-Key") String idempotencyKey,
            @Valid @RequestBody CheckoutRequest request) {
        if (!KEY_FORMAT.matcher(idempotencyKey).matches()) {
            throw ApiException.badRequest("INVALID_IDEMPOTENCY_KEY",
                    "Idempotency-Key must be 8-100 characters: letters, digits, '_' or '-'.");
        }
        CheckoutService.Result result = service.checkout(user, idempotencyKey, request);
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED)
                .header("Idempotent-Replay", String.valueOf(result.replayed()))
                .body(result.order());
    }
}
