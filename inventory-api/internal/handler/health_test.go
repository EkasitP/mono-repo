package handler_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"inventory-api/internal/handler"
)

func TestHealth(t *testing.T) {
	mux := http.NewServeMux()
	handler.RegisterRoutes(mux, nil)

	req := httptest.NewRequest("GET", "/health", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if body["status"] != "ok" || body["service"] != "inventory-api" {
		t.Fatalf("body = %v, want status=ok service=inventory-api", body)
	}
}
