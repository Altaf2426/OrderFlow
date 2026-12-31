package com.orderflow.product;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ProductRepository extends JpaRepository<Product, Long> {

    String ROW = "select new com.orderflow.product.ProductRow(p.id, p.sku, p.name, p.description, p.category, "
            + "p.price, p.active, p.createdAt, i.onHand, i.reserved, p.version) "
            + "from Product p join Inventory i on i.productId = p.id ";

    // Optional filters use sentinel values ('' / 'ALL' / -1) instead of "param is null" checks, which are
    // fragile with PostgreSQL's untyped null parameters.
    String FILTER = "where (:activeFilter = 'ALL' or (:activeFilter = 'ACTIVE' and p.active = true) "
            + "or (:activeFilter = 'INACTIVE' and p.active = false)) "
            + "and (:category = '' or p.category = :category) "
            + "and (:q = '' or lower(p.name) like concat('%', :q, '%') or lower(p.sku) like concat('%', :q, '%') "
            + "or lower(coalesce(p.description, '')) like concat('%', :q, '%')) "
            + "and (:inStockOnly = false or (i.onHand - i.reserved) > 0) "
            + "and (:maxAvailable < 0 or (i.onHand - i.reserved) <= :maxAvailable) ";

    String ORDER = "order by case when :sort = 'price_asc' then p.price end asc, "
            + "case when :sort = 'price_desc' then p.price end desc, "
            + "case when :sort = 'newest' then p.createdAt end desc, "
            + "case when :sort = 'name_desc' then p.name end desc, "
            + "case when :sort = 'stock_asc' then (i.onHand - i.reserved) end asc, "
            + "p.name asc, p.id asc";

    @Query(ROW + FILTER + ORDER)
    List<ProductRow> findRows(@Param("q") String q, @Param("category") String category,
                              @Param("activeFilter") String activeFilter, @Param("inStockOnly") boolean inStockOnly,
                              @Param("maxAvailable") int maxAvailable, @Param("sort") String sort, Pageable pageable);

    @Query("select count(p.id) from Product p join Inventory i on i.productId = p.id " + FILTER)
    long countRows(@Param("q") String q, @Param("category") String category,
                   @Param("activeFilter") String activeFilter, @Param("inStockOnly") boolean inStockOnly,
                   @Param("maxAvailable") int maxAvailable);

    @Query(ROW + "where p.id = :id")
    Optional<ProductRow> findRowById(@Param("id") Long id);

    @Query(ROW + "where p.id in :ids")
    List<ProductRow> findRowsByIds(@Param("ids") Collection<Long> ids);

    @Query("select distinct p.category from Product p where p.active = true order by p.category")
    List<String> findActiveCategories();

    boolean existsBySku(String sku);

    boolean existsBySkuAndIdNot(String sku, Long id);

    long countByActive(Boolean active);

    @Query("select count(p.id) from Product p join Inventory i on i.productId = p.id "
            + "where p.active = true and (i.onHand - i.reserved) <= :threshold")
    long countLowStock(@Param("threshold") int threshold);
}
