package com.orderflow.config;

import com.orderflow.cart.CartService;
import com.orderflow.config.AppConfigResponse.Option;
import com.orderflow.order.OrderStatus;
import com.orderflow.payment.PaymentScenario;
import com.orderflow.payment.PaymentSimulator;
import com.orderflow.product.ProductSort;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Arrays;
import java.util.List;

@RestController
@RequestMapping("/api/config")
@Tag(name = "Configuration (public)")
public class ConfigController {
    private final AppProperties props;

    public ConfigController(AppProperties props) { this.props = props; }

    @GetMapping
    @Operation(summary = "Display and business configuration for the UI (currency, statuses, sort options, limits)")
    public AppConfigResponse config() {
        List<Option> scenarios = Arrays.stream(PaymentScenario.values())
                .map(s -> new Option(s.name(), s.label(), s.description())).toList();
        List<Option> adminSorts = Arrays.stream(ProductSort.values())
                .map(s -> new Option(s.value(), s.label(), null)).toList();
        List<Option> publicSorts = Arrays.stream(ProductSort.values()).filter(s -> !s.adminOnly())
                .map(s -> new Option(s.value(), s.label(), null)).toList();
        AppProperties.Shop shop = props.shop();
        return new AppConfigResponse(shop.currency(), shop.locale(), PaymentSimulator.SIMULATED,
                shop.defaultPageSize(), shop.ordersPageSize(), shop.adminPageSize(),
                CartService.MAX_LINE_QUANTITY, props.stock().lowStockThreshold(), props.reservation().ttlMinutes(),
                Arrays.stream(OrderStatus.values()).map(Enum::name).toList(), scenarios, publicSorts, adminSorts);
    }
}
