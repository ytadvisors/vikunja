// Vikunja is a to-do list application to facilitate your life.
// Copyright 2018-present Vikunja and contributors. All rights reserved.
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.

package migration

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"code.vikunja.io/api/pkg/db"

	"github.com/stretchr/testify/require"
	"src.techknowlogick.com/xormigrate"
)

type preProjectType20261208213000 struct {
	ID    int64  `xorm:"bigint autoincr not null unique pk"`
	Title string `xorm:"varchar(250) not null"`
}

func (preProjectType20261208213000) TableName() string { return "projects" }

type postProjectType20261208213000 struct {
	ID          int64  `xorm:"bigint autoincr not null unique pk"`
	Title       string `xorm:"varchar(250) not null"`
	ProjectType string `xorm:"varchar(32) not null default 'task'"`
}

func (postProjectType20261208213000) TableName() string { return "projects" }

func TestProjectTypeMigration20261208213000(t *testing.T) {
	x, err := db.CreateTestEngine()
	require.NoError(t, err)
	t.Cleanup(func() {
		require.NoError(t, x.DropTables(preProjectType20261208213000{}))
	})
	require.NoError(t, x.DropTables(preProjectType20261208213000{}))
	require.NoError(t, x.Sync2(preProjectType20261208213000{}))

	_, err = x.Insert(
		&preProjectType20261208213000{ID: 4, Title: "B Job Automation"},
		&preProjectType20261208213000{ID: 64, Title: "L Leads"},
		&preProjectType20261208213000{ID: 76, Title: "Prospects"},
		&preProjectType20261208213000{ID: 77, Title: "C2C"},
		&preProjectType20261208213000{ID: 99, Title: "General Tasks"},
	)
	require.NoError(t, err)

	idx := slices.IndexFunc(migrations, func(m *xormigrate.Migration) bool { return m.ID == "20261208213000" })
	require.NotEqual(t, -1, idx)

	// Migration must be idempotent and run twice cleanly.
	require.NoError(t, migrations[idx].Migrate(x))
	require.NoError(t, migrations[idx].Migrate(x))

	// Migration itself must NOT hardcode instance IDs; every existing project defaults to task.
	var rows []postProjectType20261208213000
	require.NoError(t, x.OrderBy("id").Find(&rows))
	require.Len(t, rows, 5)
	for _, r := range rows {
		require.Equal(t, "task", r.ProjectType)
	}

	// Invalid project_type must be rejected at the database layer.
	_, err = x.Exec("UPDATE projects SET project_type = 'bogus' WHERE id = 99")
	require.Error(t, err)
	_, err = x.Exec("INSERT INTO projects (id, title, project_type) VALUES (100, 'Bad', 'bogus')")
	require.Error(t, err)

	// Separate ID+title-guarded backfill script updates only matching rows idempotently.
	sqlBytes, err := os.ReadFile(filepath.Join("..", "..", "scripts", "backfill-project-types.sql"))
	require.NoError(t, err)
	var sqlLines []string
	for _, ln := range strings.Split(string(sqlBytes), "\n") {
		if strings.HasPrefix(strings.TrimSpace(ln), "--") {
			continue
		}
		sqlLines = append(sqlLines, ln)
	}
	cleanSQL := strings.Join(sqlLines, "\n")
	// Verify title guard: mismatched title at ID 76 must NOT be reclassified.
	_, err = x.Exec("UPDATE projects SET title = 'Unrelated Project' WHERE id = 76")
	require.NoError(t, err)
	for _, stmt := range strings.Split(cleanSQL, ";") {
		if s := strings.TrimSpace(stmt); s != "" {
			_, err = x.Exec(s)
			require.NoError(t, err)
		}
	}
	var p76 postProjectType20261208213000
	_, err = x.ID(76).Get(&p76)
	require.NoError(t, err)
	require.Equal(t, "task", p76.ProjectType)
	// Restore title and run backfill twice to confirm idempotency.
	_, err = x.Exec("UPDATE projects SET title = 'Prospects' WHERE id = 76")
	require.NoError(t, err)
	for run := 0; run < 2; run++ {
		for _, stmt := range strings.Split(cleanSQL, ";") {
			if s := strings.TrimSpace(stmt); s != "" {
				_, err = x.Exec(s)
				require.NoError(t, err)
			}
		}
	}

	rows = nil
	require.NoError(t, x.OrderBy("id").Find(&rows))
	got := map[int64]string{}
	for _, r := range rows {
		got[r.ID] = r.ProjectType
	}
	require.Equal(t, map[int64]string{
		4:  "job_c2c",
		64: "customer",
		76: "customer",
		77: "job_c2c",
		99: "task",
	}, got)
}
