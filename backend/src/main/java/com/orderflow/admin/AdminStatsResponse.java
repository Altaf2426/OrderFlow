package com.orderflow.admin;

import com.orderflow.order.OrderStatus;

import java.math.BigDecimal;
import java.util.Map;

public record AdminStatsResponse(long totalOrders, Map<OrderStatus, Long> ordersByStatus, BigDecimal revenue,
                                 long activeProducts, long lowStockProducts, int lowStockThreshold) {}
