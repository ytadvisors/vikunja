// Vikunja is a to-do list application to facilitate your life.
// Copyright 2018-present Vikunja and contributors. All rights reserved.
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.

package migration

import (
	"fmt"

	"src.techknowlogick.com/xormigrate"
	"xorm.io/xorm"
	"xorm.io/xorm/schemas"
)

type projectType20261208213000 struct {
	ProjectType string `xorm:"varchar(32) not null default 'task'"`
}

func (projectType20261208213000) TableName() string { return "projects" }

func init() {
	migrations = append(migrations, &xormigrate.Migration{
		ID:          "20261208213000",
		Description: "Add projects.project_type column with task|customer|job_c2c check constraint",
		Migrate: func(tx *xorm.Engine) error {
			if err := partialSync(tx, projectType20261208213000{}); err != nil {
				return err
			}
			if _, err := tx.Exec("UPDATE projects SET project_type = 'task' WHERE project_type IS NULL OR project_type = ''"); err != nil {
				return err
			}
			switch tx.Dialect().URI().DBType {
			case schemas.POSTGRES:
				rows, err := tx.Query("SELECT 1 FROM pg_constraint WHERE conname = 'chk_projects_project_type'")
				if err != nil {
					return err
				}
				if len(rows) == 0 {
					if _, err := tx.Exec("ALTER TABLE projects ADD CONSTRAINT chk_projects_project_type CHECK (project_type IN ('task', 'customer', 'job_c2c'))"); err != nil {
						return err
					}
				}
			case schemas.SQLITE:
				for _, stmt := range []string{
					"CREATE TRIGGER IF NOT EXISTS chk_projects_project_type_insert BEFORE INSERT ON projects FOR EACH ROW WHEN NEW.project_type NOT IN ('task', 'customer', 'job_c2c') BEGIN SELECT RAISE(ABORT, 'invalid projects.project_type'); END",
					"CREATE TRIGGER IF NOT EXISTS chk_projects_project_type_update BEFORE UPDATE OF project_type ON projects FOR EACH ROW WHEN NEW.project_type NOT IN ('task', 'customer', 'job_c2c') BEGIN SELECT RAISE(ABORT, 'invalid projects.project_type'); END",
				} {
					if _, err := tx.Exec(stmt); err != nil {
						return err
					}
				}
			case schemas.MYSQL:
				rows, err := tx.Query("SELECT 1 FROM information_schema.table_constraints WHERE table_schema = DATABASE() AND table_name = 'projects' AND constraint_name = 'chk_projects_project_type'")
				if err != nil {
					return err
				}
				if len(rows) == 0 {
					if _, err := tx.Exec("ALTER TABLE projects ADD CONSTRAINT chk_projects_project_type CHECK (project_type IN ('task', 'customer', 'job_c2c'))"); err != nil {
						return err
					}
				}
			default:
				return fmt.Errorf("unsupported db dialect %q for project_type constraint", tx.Dialect().URI().DBType)
			}
			return nil
		},
		Rollback: func(tx *xorm.Engine) error {
			return nil
		},
	})
}
