package com.orderflow.cart;

import com.orderflow.cart.CartDtos.AddCartItemRequest;
import com.orderflow.cart.CartDtos.CartResponse;
import com.orderflow.cart.CartDtos.UpdateCartItemRequest;
import com.orderflow.security.AuthUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Every endpoint returns the full, freshly computed cart so the client never has to merge state itself. */
@RestController
@RequestMapping("/api/cart")
@Tag(name = "Cart")
public class CartController {
    private final CartService service;

    public CartController(CartService service) { this.service = service; }

    @GetMapping
    public CartResponse get(@AuthenticationPrincipal AuthUser user) { return service.getCart(user.id()); }

    @PostMapping("/items")
    @Operation(summary = "Add a product (increments quantity if already in the cart)")
    public CartResponse add(@AuthenticationPrincipal AuthUser user, @Valid @RequestBody AddCartItemRequest request) {
        return service.add(user.id(), request);
    }

    @PutMapping("/items/{productId}")
    @Operation(summary = "Set the quantity of a cart line")
    public CartResponse setQuantity(@AuthenticationPrincipal AuthUser user, @PathVariable Long productId,
                                    @Valid @RequestBody UpdateCartItemRequest request) {
        return service.setQuantity(user.id(), productId, request);
    }

    @DeleteMapping("/items/{productId}")
    public CartResponse remove(@AuthenticationPrincipal AuthUser user, @PathVariable Long productId) {
        return service.remove(user.id(), productId);
    }

    @DeleteMapping
    public CartResponse clear(@AuthenticationPrincipal AuthUser user) { return service.clear(user.id()); }
}
