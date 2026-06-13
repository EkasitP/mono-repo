package handler

import (
	"encoding/json"
	"net/http"
)

// RegisterRoutes wires all inventory routes onto mux. q may be nil for routes
// that don't touch the database (e.g. /health) — stock routes are added in a
// later task once the db layer exists.
func RegisterRoutes(mux *http.ServeMux, q any) {
	mux.HandleFunc("GET /health", handleHealth)
}

func handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{
		"status":  "ok",
		"service": "inventory-api",
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
