package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"inventory-api/internal/consumer"
	"inventory-api/internal/db"
	"inventory-api/internal/dbconn"
	"inventory-api/internal/handler"
	"inventory-api/internal/migrate"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	dsn := os.Getenv("DATABASE_URL")
	if err := migrate.Run(dsn, "migrations"); err != nil {
		slog.Error("migrations failed", "err", err)
		os.Exit(1)
	}

	pool, err := dbconn.New(ctx)
	if err != nil {
		slog.Error("db pool failed", "err", err)
		os.Exit(1)
	}
	queries := db.New(pool)

	mux := http.NewServeMux()
	handler.RegisterRoutes(mux, queries)
	srv := &http.Server{Addr: ":" + getEnv("PORT", "4001"), Handler: mux}

	cons := consumer.New(os.Getenv("RABBITMQ_URL"), queries)
	consumerDone := make(chan struct{})
	go func() { cons.Run(ctx); close(consumerDone) }()

	go func() {
		slog.Info("inventory-api listening", "addr", srv.Addr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			slog.Error("http error", "err", err)
		}
	}()

	<-ctx.Done()
	slog.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
	<-consumerDone
	pool.Close()
	slog.Info("shutdown complete")
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
