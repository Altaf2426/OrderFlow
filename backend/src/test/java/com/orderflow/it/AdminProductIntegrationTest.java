package com.orderflow.it;

import com.orderflow.support.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminProductIntegrationTest extends AbstractIntegrationTest {

    private Map<String, Object> body(String sku, String price, Integer stock) {
        Map<String, Object> m = new HashMap<>();
        m.put("sku", sku); m.put("name", "Widget " + sku); m.put("category", "Gadgets");
        m.put("description", "A widget"); m.put("price", price);
        if (stock != null) m.put("initialStock", stock);
        return m;
    }

    @Test
    void customersCannotUseAdminProductEndpoints() throws Exception {
        String customer = register("nope@example.com");
        call(post("/api/admin/products"), customer, body("X-1", "5.00", 1)).andExpect(status().isForbidden());
        getAs(customer, "/api/admin/products").andExpect(status().isForbidden());
    }

    @Test
    void adminCreatesEditsDeactivatesAndAdjustsStock() throws Exception {
        String admin = adminToken();
        long id = read(call(post("/api/admin/products"), admin, body("new-1", "19.99", 12))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.sku").value("NEW-1"))
                .andExpect(jsonPath("$.onHandQuantity").value(12))).get("id").asLong();

        call(post("/api/admin/products"), admin, body("NEW-1", "5.00", 0)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE_SKU"));
        call(post("/api/admin/products"), admin, body("BAD", "0", 0)).andExpect(status().isBadRequest());

        long version = read(getAs(admin, "/api/admin/products/" + id)).get("version").asLong();
        Map<String, Object> edit = body("NEW-1", "24.99", null);
        edit.put("version", version);
        call(put("/api/admin/products/" + id), admin, edit).andExpect(status().isOk()).andExpect(jsonPath("$.price").value(24.99));
        call(put("/api/admin/products/" + id), admin, edit).andExpect(status().isConflict())      // same (now stale) version again
                .andExpect(jsonPath("$.code").value("STALE_PRODUCT"));

        call(post("/api/admin/products/" + id + "/stock-adjustments"), admin, Map.of("delta", -5, "reason", "Damaged"))
                .andExpect(jsonPath("$.onHandQuantity").value(7));
        call(post("/api/admin/products/" + id + "/stock-adjustments"), admin, Map.of("delta", -50, "reason", "Typo"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STOCK_BELOW_RESERVED"));
        getAs(admin, "/api/admin/products/" + id + "/inventory-movements").andExpect(jsonPath("$.content", hasSize(2)));

        call(post("/api/admin/products/" + id + "/deactivate"), admin, null).andExpect(jsonPath("$.active").value(false));
        getAs(null, "/api/products").andExpect(jsonPath("$.totalElements").value(0));
        getAs(admin, "/api/admin/products?status=INACTIVE").andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    void stockCannotBeReducedBelowWhatOpenOrdersReserved() throws Exception {
        long pid = createProduct("RSV-1", "10.00", 5);
        String customer = register("holder@example.com");
        placeOrder(customer, pid, 4);                                         // reserved = 4
        String admin = adminToken();
        call(post("/api/admin/products/" + pid + "/stock-adjustments"), admin, Map.of("delta", -2, "reason", "Audit"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STOCK_BELOW_RESERVED"));
        call(post("/api/admin/products/" + pid + "/stock-adjustments"), admin, Map.of("delta", -1, "reason", "Audit"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.availableQuantity").value(0));
    }
}
