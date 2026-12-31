package com.orderflow.product;

import com.orderflow.common.PageResponse;
import com.orderflow.product.ProductDtos.ProductResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/products")
@Tag(name = "Catalogue (public)")
public class ProductController {
    private final ProductService service;

    public ProductController(ProductService service) { this.service = service; }

    @GetMapping
    @Operation(summary = "Search active products",
            description = "sort: name_asc (default) | name_desc | price_asc | price_desc | newest. page is 0-based, size is capped at 100.")
    public PageResponse<ProductResponse> list(@RequestParam(required = false) String q,
                                              @RequestParam(required = false) String category,
                                              @RequestParam(defaultValue = "false") boolean inStock,
                                              @RequestParam(required = false) String sort,
                                              @RequestParam(defaultValue = "0") int page,
                                              @RequestParam(defaultValue = "${orderflow.shop.default-page-size}") int size) {
        return service.catalogue(q, category, inStock, sort, page, size);
    }

    @GetMapping("/categories")
    @Operation(summary = "Categories that contain at least one active product")
    public List<String> categories() { return service.categories(); }

    @GetMapping("/{id}")
    @Operation(summary = "Product details (inactive products are returned with active=false and availability=UNAVAILABLE)")
    public ProductResponse get(@PathVariable Long id) { return service.getPublic(id); }
}
