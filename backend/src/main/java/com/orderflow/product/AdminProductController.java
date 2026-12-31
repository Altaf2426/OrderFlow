package com.orderflow.product;

import com.orderflow.common.PageResponse;
import com.orderflow.product.ProductDtos.AdminProductResponse;
import com.orderflow.product.ProductDtos.MovementResponse;
import com.orderflow.product.ProductDtos.ProductUpsertRequest;
import com.orderflow.product.ProductDtos.StockAdjustmentRequest;
import com.orderflow.security.AuthUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** ADMIN only (enforced in SecurityConfig for /api/admin/**). */
@RestController
@RequestMapping("/api/admin/products")
@Tag(name = "Admin - Products & inventory")
public class AdminProductController {
    private final ProductService service;

    public AdminProductController(ProductService service) { this.service = service; }

    @GetMapping
    @Operation(summary = "List all products incl. inactive, with stock levels",
            description = "status: ALL (default) | ACTIVE | INACTIVE. lowStock=true limits to available <= threshold. "
                    + "sort: name_asc | name_desc | price_asc | price_desc | newest | stock_asc.")
    public PageResponse<AdminProductResponse> list(@RequestParam(required = false) String q,
                                                   @RequestParam(required = false) String category,
                                                   @RequestParam(required = false) String status,
                                                   @RequestParam(defaultValue = "false") boolean lowStock,
                                                   @RequestParam(required = false) String sort,
                                                   @RequestParam(defaultValue = "0") int page,
                                                   @RequestParam(defaultValue = "${orderflow.shop.admin-page-size}") int size) {
        return service.adminSearch(q, category, status, lowStock, sort, page, size);
    }

    @GetMapping("/{id}")
    public AdminProductResponse get(@PathVariable Long id) { return service.adminGet(id); }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a product with optional initial stock")
    public AdminProductResponse create(@Valid @RequestBody ProductUpsertRequest request, @AuthenticationPrincipal AuthUser user) {
        return service.create(request, user.id());
    }

    @PutMapping("/{id}")
    @Operation(summary = "Update product details (send the last seen 'version' to detect stale edits)")
    public AdminProductResponse update(@PathVariable Long id, @Valid @RequestBody ProductUpsertRequest request) {
        return service.update(id, request);
    }

    @PostMapping("/{id}/deactivate")
    @Operation(summary = "Soft-delete: hide from catalogue and block purchases")
    public AdminProductResponse deactivate(@PathVariable Long id) { return service.setActive(id, false); }

    @PostMapping("/{id}/activate")
    public AdminProductResponse activate(@PathVariable Long id) { return service.setActive(id, true); }

    @PostMapping("/{id}/stock-adjustments")
    @Operation(summary = "Signed on-hand stock adjustment; cannot drop below reserved quantity")
    public AdminProductResponse adjustStock(@PathVariable Long id, @Valid @RequestBody StockAdjustmentRequest request,
                                            @AuthenticationPrincipal AuthUser user) {
        return service.adjustStock(id, request, user.id());
    }

    @GetMapping("/{id}/inventory-movements")
    @Operation(summary = "Audit trail of stock changes, newest first")
    public PageResponse<MovementResponse> movements(@PathVariable Long id,
                                                    @RequestParam(defaultValue = "0") int page,
                                                    @RequestParam(defaultValue = "${orderflow.shop.admin-page-size}") int size) {
        return service.movements(id, page, size);
    }
}
