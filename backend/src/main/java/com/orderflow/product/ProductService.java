package com.orderflow.product;

import com.orderflow.common.ApiException;
import com.orderflow.common.PageResponse;
import com.orderflow.common.Texts;
import com.orderflow.config.AppProperties;
import com.orderflow.inventory.Inventory;
import com.orderflow.inventory.InventoryMovementRepository;
import com.orderflow.inventory.InventoryRepository;
import com.orderflow.inventory.InventoryService;
import com.orderflow.product.ProductDtos.AdminProductResponse;
import com.orderflow.product.ProductDtos.MovementResponse;
import com.orderflow.product.ProductDtos.ProductResponse;
import com.orderflow.product.ProductDtos.ProductUpsertRequest;
import com.orderflow.product.ProductDtos.StockAdjustmentRequest;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;

@Service
public class ProductService {
    private static final Set<String> STATUSES = Set.of("ALL", "ACTIVE", "INACTIVE");

    private final ProductRepository products;
    private final InventoryRepository inventoryRepository;
    private final InventoryService inventory;
    private final InventoryMovementRepository movements;
    private final AppProperties props;

    public ProductService(ProductRepository products, InventoryRepository inventoryRepository, InventoryService inventory,
                          InventoryMovementRepository movements, AppProperties props) {
        this.products = products; this.inventoryRepository = inventoryRepository; this.inventory = inventory;
        this.movements = movements; this.props = props;
    }

    // ---------- public catalogue ----------

    @Transactional(readOnly = true)
    public PageResponse<ProductResponse> catalogue(String q, String category, boolean inStockOnly, String sort, int page, int size) {
        return PageResponse.of(query(q, category, "ACTIVE", inStockOnly, -1, ProductSort.parse(sort, false), page, size), this::toResponse);
    }

    @Transactional(readOnly = true)
    public ProductResponse getPublic(Long id) {
        return products.findRowById(id).map(this::toResponse).orElseThrow(() -> ApiException.notFound("Product"));
    }

    @Transactional(readOnly = true)
    public List<String> categories() { return products.findActiveCategories(); }

    // ---------- admin ----------

    @Transactional(readOnly = true)
    public PageResponse<AdminProductResponse> adminSearch(String q, String category, String status, boolean lowStock,
                                                          String sort, int page, int size) {
        String st = status == null || status.isBlank() ? "ALL" : status.trim().toUpperCase();
        if (!STATUSES.contains(st)) {
            throw ApiException.badRequest("INVALID_PARAMETER", "status must be ALL, ACTIVE or INACTIVE.");
        }
        int max = lowStock ? props.stock().lowStockThreshold() : -1;
        return PageResponse.of(query(q, category, st, false, max, ProductSort.parse(sort, true), page, size), this::toAdminResponse);
    }

    @Transactional(readOnly = true)
    public AdminProductResponse adminGet(Long id) {
        return products.findRowById(id).map(this::toAdminResponse).orElseThrow(() -> ApiException.notFound("Product"));
    }

    @Transactional
    public AdminProductResponse create(ProductUpsertRequest req, Long actorId) {
        String sku = req.sku().trim().toUpperCase();
        if (products.existsBySku(sku)) {
            throw ApiException.conflict("DUPLICATE_SKU", "A product with SKU '" + sku + "' already exists.");
        }
        Product p = products.save(new Product(sku, req.name().trim(), blankToNull(req.description()),
                req.category().trim(), req.price()));
        int stock = req.initialStock() == null ? 0 : req.initialStock();
        inventoryRepository.save(new Inventory(p.getId(), stock, 0));
        inventory.recordInitialStock(p.getId(), stock, actorId);
        return adminGet(p.getId());
    }

    @Transactional
    public AdminProductResponse update(Long id, ProductUpsertRequest req) {
        Product p = products.findById(id).orElseThrow(() -> ApiException.notFound("Product"));
        if (req.version() != null && !req.version().equals(p.getVersion())) {
            throw ApiException.conflict("STALE_PRODUCT", "This product was modified by someone else. Reload it and try again.");
        }
        String sku = req.sku().trim().toUpperCase();
        if (products.existsBySkuAndIdNot(sku, id)) {
            throw ApiException.conflict("DUPLICATE_SKU", "A product with SKU '" + sku + "' already exists.");
        }
        p.setSku(sku);
        p.setName(req.name().trim());
        p.setDescription(blankToNull(req.description()));
        p.setCategory(req.category().trim());
        p.setPrice(req.price());
        products.flush();                       // surface optimistic-lock failures now, inside the transaction
        return adminGet(id);
    }

    @Transactional
    public AdminProductResponse setActive(Long id, boolean active) {
        Product p = products.findById(id).orElseThrow(() -> ApiException.notFound("Product"));
        p.setActive(active);
        products.flush();
        return adminGet(id);
    }

    @Transactional
    public AdminProductResponse adjustStock(Long id, StockAdjustmentRequest req, Long actorId) {
        if (!products.existsById(id)) throw ApiException.notFound("Product");
        inventory.adjust(id, req.delta(), req.reason().trim(), actorId);
        return adminGet(id);
    }

    @Transactional(readOnly = true)
    public PageResponse<MovementResponse> movements(Long id, int page, int size) {
        if (!products.existsById(id)) throw ApiException.notFound("Product");
        Pageable pageable = PageRequest.of(Texts.clampPage(page), Texts.clampSize(size), Sort.by(Sort.Direction.DESC, "id"));
        return PageResponse.of(movements.findByProductId(id, pageable), MovementResponse::from);
    }

    // ---------- helpers ----------

    private Page<ProductRow> query(String q, String category, String activeFilter, boolean inStockOnly,
                                   int maxAvailable, ProductSort sort, int page, int size) {
        Pageable pageable = PageRequest.of(Texts.clampPage(page), Texts.clampSize(size));
        String like = Texts.likeTerm(q);
        String cat = Texts.blankToEmpty(category);
        List<ProductRow> rows = products.findRows(like, cat, activeFilter, inStockOnly, maxAvailable, sort.value(), pageable);
        long total = products.countRows(like, cat, activeFilter, inStockOnly, maxAvailable);
        return new PageImpl<>(rows, pageable, total);
    }

    private Availability availabilityOf(ProductRow r) {
        if (!r.active()) return Availability.UNAVAILABLE;
        int available = r.available();
        if (available <= 0) return Availability.OUT_OF_STOCK;
        return available <= props.stock().lowStockThreshold() ? Availability.LOW_STOCK : Availability.IN_STOCK;
    }

    public ProductResponse toResponse(ProductRow r) {
        return new ProductResponse(r.id(), r.sku(), r.name(), r.description(), r.category(), r.price(), r.active(),
                Math.max(0, r.available()), availabilityOf(r), r.createdAt());
    }

    public AdminProductResponse toAdminResponse(ProductRow r) {
        return new AdminProductResponse(r.id(), r.sku(), r.name(), r.description(), r.category(), r.price(), r.active(),
                r.onHand(), r.reserved(), r.available(), availabilityOf(r), r.version(), r.createdAt());
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
