package handler

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"inventory-api/internal/db"
)

type StockHandler struct {
	q db.Querier
}

// RegisterRoutes wires all inventory routes. q may be nil only if no stock
// route is exercised (e.g. a health-only test).
func RegisterRoutes(mux *http.ServeMux, q db.Querier) {
	mux.HandleFunc("GET /health", handleHealth)
	if q == nil {
		return
	}
	h := &StockHandler{q: q}
	mux.HandleFunc("GET /stock/{productId}", h.GetStock)
	mux.HandleFunc("PUT /stock/{productId}", h.PutStock)
}

func handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "service": "inventory-api"})
}

func (h *StockHandler) GetStock(w http.ResponseWriter, r *http.Request) {
	var pid pgtype.UUID
	if err := pid.Scan(r.PathValue("productId")); err != nil {
		http.Error(w, "invalid productId", http.StatusBadRequest)
		return
	}
	row, err := h.q.GetStock(r.Context(), pid)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			http.NotFound(w, r)
			return
		}
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"productId": row.ProductID.String(),
		"storeId":   row.StoreID.String(),
		"stock":     row.Quantity,
	})
}

func (h *StockHandler) PutStock(w http.ResponseWriter, r *http.Request) {
	var pid pgtype.UUID
	if err := pid.Scan(r.PathValue("productId")); err != nil {
		http.Error(w, "invalid productId", http.StatusBadRequest)
		return
	}
	var body struct {
		StoreID  string `json:"storeId"`
		Quantity int32  `json:"quantity"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, "invalid body", http.StatusBadRequest)
		return
	}
	var sid pgtype.UUID
	if err := sid.Scan(body.StoreID); err != nil {
		http.Error(w, "invalid storeId", http.StatusBadRequest)
		return
	}
	row, err := h.q.UpsertStock(r.Context(), db.UpsertStockParams{
		ProductID: pid,
		StoreID:   sid,
		Quantity:  body.Quantity,
	})
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"productId": row.ProductID.String(),
		"storeId":   row.StoreID.String(),
		"stock":     row.Quantity,
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
