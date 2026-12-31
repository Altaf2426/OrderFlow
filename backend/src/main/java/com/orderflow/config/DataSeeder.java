package com.orderflow.config;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.orderflow.inventory.Inventory;
import com.orderflow.inventory.InventoryRepository;
import com.orderflow.product.Product;
import com.orderflow.product.ProductRepository;
import com.orderflow.user.Role;
import com.orderflow.user.User;
import com.orderflow.user.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.util.List;

/**
 * Writes demo data to the REAL database on first start. Users come from orderflow.seed.* properties and the catalogue
 * from classpath:seed-products.json, so nothing is hard-coded here. Disable with SEED_ENABLED=false.
 */
@Component
@ConditionalOnProperty(name = "orderflow.seed.enabled", havingValue = "true")
public class DataSeeder implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(DataSeeder.class);

    public record SeedProduct(String sku, String name, String description, String category, BigDecimal price, int stock) {}

    private final UserRepository users;
    private final ProductRepository products;
    private final InventoryRepository inventory;
    private final PasswordEncoder encoder;
    private final ObjectMapper mapper;
    private final AppProperties props;

    public DataSeeder(UserRepository users, ProductRepository products, InventoryRepository inventory,
                      PasswordEncoder encoder, ObjectMapper mapper, AppProperties props) {
        this.users = users; this.products = products; this.inventory = inventory;
        this.encoder = encoder; this.mapper = mapper; this.props = props;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) throws IOException {
        AppProperties.Seed seed = props.seed();
        if (users.count() == 0) {
            users.save(new User(seed.adminEmail(), encoder.encode(seed.adminPassword()), seed.adminName(), Role.ADMIN));
            users.save(new User(seed.customerEmail(), encoder.encode(seed.customerPassword()), seed.customerName(), Role.CUSTOMER));
            log.info("Seeded demo users: {} (ADMIN) and {} (CUSTOMER)", seed.adminEmail(), seed.customerEmail());
        }
        if (products.count() == 0) {
            try (InputStream in = new ClassPathResource("seed-products.json").getInputStream()) {
                List<SeedProduct> list = mapper.readValue(in, new TypeReference<List<SeedProduct>>() {});
                for (SeedProduct sp : list) {
                    Product p = products.save(new Product(sp.sku(), sp.name(), sp.description(), sp.category(), sp.price()));
                    inventory.save(new Inventory(p.getId(), sp.stock(), 0));
                }
                log.info("Seeded {} demo products from seed-products.json", list.size());
            }
        }
    }
}
