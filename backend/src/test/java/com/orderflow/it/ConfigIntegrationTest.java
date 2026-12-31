package com.orderflow.it;

import com.orderflow.support.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ConfigIntegrationTest extends AbstractIntegrationTest {

    @Test
    void publicConfigDescribesEverythingTheUiNeeds() throws Exception {
        getAs(null, "/api/config")                                  // no token: the UI needs it before login
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("USD"))
                .andExpect(jsonPath("$.paymentSimulated").value(true))
                .andExpect(jsonPath("$.maxLineQuantity").value(99))
                .andExpect(jsonPath("$.orderStatuses", contains("PENDING_PAYMENT", "PAYMENT_FAILED", "PAID", "SHIPPED", "DELIVERED", "CANCELLED")))
                .andExpect(jsonPath("$.paymentScenarios", hasSize(3)))
                .andExpect(jsonPath("$.paymentScenarios[0].value").value("APPROVE"))
                .andExpect(jsonPath("$.catalogueSorts", hasSize(5)))        // stock_asc is admin-only
                .andExpect(jsonPath("$.adminProductSorts", hasSize(6)));
    }

    @Test
    void adminOnlySortIsIgnoredOnThePublicCatalogue() throws Exception {
        createProduct("A-1", "5.00", 9);
        createProduct("B-1", "6.00", 1);
        // stock_asc would put B-1 first; the public catalogue falls back to name order, so A-1 stays first
        getAs(null, "/api/products?sort=stock_asc").andExpect(jsonPath("$.content[0].sku").value("A-1"));
        getAs(adminToken(), "/api/admin/products?sort=stock_asc").andExpect(jsonPath("$.content[0].sku").value("B-1"));
    }
}
