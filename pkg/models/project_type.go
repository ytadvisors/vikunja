// Vikunja is a to-do list application to facilitate your life.
// Copyright 2018-present Vikunja and contributors. All rights reserved.
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.

package models

import (
	"fmt"
	"net/http"

	"code.vikunja.io/api/pkg/web"

	"xorm.io/xorm"
)

// ProjectType classifies a project's workflow template.
type ProjectType string

const (
	ProjectTypeTask     ProjectType = "task"
	ProjectTypeCustomer ProjectType = "customer"
	ProjectTypeJobC2C   ProjectType = "job_c2c"
)

// ErrCodeInvalidProjectType holds the unique error code for an invalid project_type value.
const ErrCodeInvalidProjectType = 3022

// ErrInvalidProjectType is returned with HTTP 400 when project_type is not task, customer, or job_c2c.
type ErrInvalidProjectType struct {
	ProjectType string
}

func IsErrInvalidProjectType(err error) bool {
	_, ok := err.(ErrInvalidProjectType)
	return ok
}

func (e ErrInvalidProjectType) Error() string {
	return fmt.Sprintf("Invalid project_type %q: must be task, customer, or job_c2c", e.ProjectType)
}

func (e ErrInvalidProjectType) HTTPError() web.HTTPError {
	return web.HTTPError{
		HTTPCode: http.StatusBadRequest,
		Code:     ErrCodeInvalidProjectType,
		Message:  e.Error(),
	}
}

// NormalizeProjectType defaults an omitted project_type to task and rejects unknown values.
func NormalizeProjectType(pt ProjectType) (ProjectType, error) {
	switch pt {
	case "", ProjectTypeTask:
		return ProjectTypeTask, nil
	case ProjectTypeCustomer, ProjectTypeJobC2C:
		return pt, nil
	default:
		return "", ErrInvalidProjectType{ProjectType: string(pt)}
	}
}

// DefaultKanbanBucketTitles returns the ordered default Kanban bucket names for a project type.
func DefaultKanbanBucketTitles(pt ProjectType) []string {
	switch pt {
	case ProjectTypeCustomer:
		return []string{
			"New / Backlog",
			"Qualified",
			"Contacted",
			"Discovery",
			"Proposal Sent",
			"Negotiation",
			"Closed Won / Onboarding",
			"Active Customer",
			"At Risk / Renewal",
			"Closed Lost / Hold",
		}
	case ProjectTypeJobC2C:
		return []string{
			"New / Intake",
			"Qualified / Matching",
			"Applied / Submitted",
			"Recruiter Screen",
			"Interviewing",
			"Offer / Negotiation",
			"Placed / Active Contract",
			"Closed / Passed",
		}
	default:
		return []string{
			"Backlog",
			"To-Do",
			"In Progress",
			"In Review",
			"Blocked",
			"Done",
		}
	}
}

// ProjectTeamSummary is the batched team summary exposed on Project.teams.
type ProjectTeamSummary struct {
	ID         int64      `json:"id"`
	Name       string     `json:"name"`
	Permission Permission `json:"permission"`
}

type projectTeamRow struct {
	ProjectID  int64      `xorm:"project_id"`
	TeamID     int64      `xorm:"team_id"`
	TeamName   string     `xorm:"team_name"`
	Permission Permission `xorm:"permission"`
}

// loadProjectTeamsMap loads team summaries for all given projects in a single batched query,
// respecting team readability for non-admin users and omitting team info on link shares.
func loadProjectTeamsMap(s *xorm.Session, projectIDs []int64, a web.Auth) (map[int64][]ProjectTeamSummary, error) {
	result := make(map[int64][]ProjectTeamSummary, len(projectIDs))
	if len(projectIDs) == 0 || a == nil {
		return result, nil
	}
	if _, isShare := a.(*LinkSharing); isShare {
		return result, nil
	}
	realIDs := make([]int64, 0, len(projectIDs))
	for _, id := range projectIDs {
		if id > 0 {
			realIDs = append(realIDs, id)
		}
	}
	if len(realIDs) == 0 {
		return result, nil
	}
	// Check instance-admin before building the XORM query because isInstanceAdmin queries session s.
	isAdmin := isInstanceAdmin(s, a)
	rows := []projectTeamRow{}
	query := s.Table("team_projects").
		Select("team_projects.project_id AS project_id, teams.id AS team_id, teams.name AS team_name, team_projects.permission AS permission").
		Join("INNER", "teams", "team_projects.team_id = teams.id").
		In("team_projects.project_id", realIDs)
	if !isAdmin {
		query = query.Where(readableTeamSearchCond(a))
	}
	if err := query.OrderBy("team_projects.project_id ASC, teams.name ASC, teams.id ASC").Find(&rows); err != nil {
		return nil, err
	}
	for _, r := range rows {
		result[r.ProjectID] = append(result[r.ProjectID], ProjectTeamSummary{
			ID:         r.TeamID,
			Name:       r.TeamName,
			Permission: r.Permission,
		})
	}
	return result, nil
}
