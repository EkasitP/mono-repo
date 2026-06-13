package migrate

import (
	"errors"
	"fmt"
	"strings"

	"github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/pgx/v5"
	_ "github.com/golang-migrate/migrate/v4/source/file"
)

// Run applies all up migrations from migrationsDir. Idempotent.
//
// golang-migrate's pgx/v5 driver registers the "pgx5" URL scheme, whereas
// pgxpool (and our DATABASE_URL) use "postgresql"/"postgres". Rewrite the
// scheme here so a single DATABASE_URL works for both.
func Run(databaseURL, migrationsDir string) error {
	migrateURL := databaseURL
	if strings.HasPrefix(migrateURL, "postgresql://") {
		migrateURL = "pgx5://" + strings.TrimPrefix(migrateURL, "postgresql://")
	} else if strings.HasPrefix(migrateURL, "postgres://") {
		migrateURL = "pgx5://" + strings.TrimPrefix(migrateURL, "postgres://")
	}
	m, err := migrate.New("file://"+migrationsDir, migrateURL)
	if err != nil {
		return fmt.Errorf("migrate.New: %w", err)
	}
	defer m.Close()
	if err := m.Up(); err != nil && !errors.Is(err, migrate.ErrNoChange) {
		return fmt.Errorf("migrate.Up: %w", err)
	}
	return nil
}
