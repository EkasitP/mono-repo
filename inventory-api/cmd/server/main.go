package main

import (
	"log/slog"
	"net/http"
	"os"

	"inventory-api/internal/handler"
)

func main() {
	mux := http.NewServeMux()
	handler.RegisterRoutes(mux, nil)

	addr := ":" + getEnv("PORT", "4001")
	slog.Info("inventory-api listening", "addr", addr)
	if err := http.ListenAndServe(addr, mux); err != nil {
		slog.Error("server error", "err", err)
		os.Exit(1)
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
