package com.orderflow.support;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Full-stack tests: real HTTP layer (MockMvc), real security filter chain, real PostgreSQL (database orderflow_test).
 * Tests are NOT @Transactional on purpose: the concurrency tests need genuinely separate, committed transactions.
 * Prerequisite: a PostgreSQL database named orderflow_test owned by user orderflow (see backend/README.md).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public abstract class AbstractIntegrationTest {
    @Autowired protected MockMvc mvc;
    @Autowired protected ObjectMapper json;
    @Autowired protected JdbcTemplate jdbc;
    @Autowired protected PasswordEncoder encoder;

    @BeforeEach
    void cleanDatabase() {
        jdbc.execute("truncate table idempotency_keys, payments, order_status_history, order_items, orders, "
                + "inventory_movements, cart_items, inventory, products, users restart identity cascade");
    }

    protected ResultActions call(MockHttpServletRequestBuilder request, String token, Object body) throws Exception {
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        return mvc.perform(request);
    }

    protected JsonNode read(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString());
    }

    protected String register(String email) throws Exception {
        ResultActions r = call(post("/api/auth/register"), null,
                Map.of("email", email, "password", "Passw0rd!x", "fullName", "Test " + email));
        return read(r).get("accessToken").asText();
    }

    protected String adminToken() throws Exception {
        jdbc.update("insert into users(email, password_hash, full_name, role) values (?, ?, 'Admin', 'ADMIN')",
                "admin@test.io", encoder.encode("Admin123!"));
        ResultActions r = call(post("/api/auth/login"), null, Map.of("email", "admin@test.io", "password", "Admin123!"));
        return read(r).get("accessToken").asText();
    }

    protected long createProduct(String sku, String price, int stock) {
        Long id = jdbc.queryForObject("insert into products(sku, name, category, price) values (?, ?, 'Gadgets', ?) returning id",
                Long.class, sku, "Product " + sku, new BigDecimal(price));
        jdbc.update("insert into inventory(product_id, on_hand) values (?, ?)", id, stock);
        return id;
    }

    protected int intQuery(String sql, Object... args) {
        Integer v = jdbc.queryForObject(sql, Integer.class, args);
        return v == null ? 0 : v;
    }

    protected ResultActions addToCart(String token, long productId, int qty) throws Exception {
        return call(post("/api/cart/items"), token, Map.of("productId", productId, "quantity", qty));
    }

    protected ResultActions checkout(String token, String key) throws Exception {
        return call(post("/api/checkout").header("Idempotency-Key", key), token,
                Map.of("shippingName", "Test Person", "shippingAddress", "1 Test Street, Testville"));
    }

    protected ResultActions pay(String token, long orderId, String scenario) throws Exception {
        return call(post("/api/orders/" + orderId + "/pay"), token, Map.of("scenario", scenario));
    }

    /** Adds the product to the cart, checks out with a fresh key, returns the new order id. */
    protected long placeOrder(String token, long productId, int qty) throws Exception {
        addToCart(token, productId, qty);
        return read(checkout(token, "key-" + UUID.randomUUID())).get("id").asLong();
    }

    protected ResultActions getAs(String token, String url) throws Exception {
        return call(get(url), token, null);
    }
}
