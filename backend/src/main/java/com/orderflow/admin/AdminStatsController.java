package com.orderflow.admin;

import com.orderflow.config.AppProperties;
import com.orderflow.order.OrderRepository;
import com.orderflow.order.OrderStatus;
import com.orderflow.product.ProductRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;

@RestController
@RequestMapping("/api/admin/stats")
@Tag(name = "Admin - Overview")
public class AdminStatsController {
    private final OrderRepository orders;
    private final ProductRepository products;
    private final AppProperties props;

    public AdminStatsController(OrderRepository orders, ProductRepository products, AppProperties props) {
        this.orders = orders; this.products = products; this.props = props;
    }

    @GetMapping
    @Transactional(readOnly = true)
    @Operation(summary = "Headline metrics. revenue = total of PAID + SHIPPED + DELIVERED orders.")
    public AdminStatsResponse stats() {
        Map<OrderStatus, Long> byStatus = new EnumMap<>(OrderStatus.class);
        for (OrderStatus s : OrderStatus.values()) byStatus.put(s, 0L);
        long total = 0;
        for (Object[] row : orders.countGroupedByStatus()) {
            long n = ((Number) row[1]).longValue();
            byStatus.put((OrderStatus) row[0], n);
            total += n;
        }
        BigDecimal revenue = orders.sumTotalByStatuses(EnumSet.of(OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED));
        int threshold = props.stock().lowStockThreshold();
        return new AdminStatsResponse(total, byStatus, revenue == null ? BigDecimal.ZERO : revenue,
                products.countByActive(true), products.countLowStock(threshold), threshold);
    }
}
