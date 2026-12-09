// Vikunja is a to-do list application to facilitate your life.
// Copyright 2018-present Vikunja and contributors. All rights reserved.
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.

package models

import (
	"encoding/json"
	"net/http"
	"testing"

	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/user"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func bucketTitlesForKanban(t *testing.T, p *Project) ([]string, *ProjectView, []*Bucket) {
	t.Helper()
	s := db.NewSession()
	defer s.Close()
	var kanban ProjectView
	exists, err := s.Where("project_id = ? AND view_kind = ?", p.ID, ProjectViewKindKanban).Get(&kanban)
	require.NoError(t, err)
	require.True(t, exists)
	var buckets []*Bucket
	require.NoError(t, s.Where("project_view_id = ?", kanban.ID).OrderBy("position ASC").Find(&buckets))
	titles := make([]string, len(buckets))
	for i, b := range buckets {
		titles[i] = b.Title
	}
	return titles, &kanban, buckets
}

func TestProjectTypeCreateBucketsAndValidation(t *testing.T) {
	u := &user.User{ID: 1}

	t.Run("default omitted is task with 6 exact buckets", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()
		p := &Project{Title: "Default Task Flow"}
		require.NoError(t, p.Create(s, u))
		require.NoError(t, s.Commit())

		assert.Equal(t, ProjectTypeTask, p.ProjectType)
		titles, kv, buckets := bucketTitlesForKanban(t, p)
		assert.Equal(t, []string{"Backlog", "To-Do", "In Progress", "In Review", "Blocked", "Done"}, titles)
		assert.Equal(t, buckets[0].ID, kv.DefaultBucketID)
		assert.Equal(t, buckets[len(buckets)-1].ID, kv.DoneBucketID)
	})

	t.Run("customer creates 10 exact buckets", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()
		p := &Project{Title: "Customer Pipeline", ProjectType: ProjectTypeCustomer}
		require.NoError(t, p.Create(s, u))
		require.NoError(t, s.Commit())

		assert.Equal(t, ProjectTypeCustomer, p.ProjectType)
		titles, kv, buckets := bucketTitlesForKanban(t, p)
		assert.Equal(t, []string{
			"New / Backlog", "Qualified", "Contacted", "Discovery", "Proposal Sent",
			"Negotiation", "Closed Won / Onboarding", "Active Customer", "At Risk / Renewal", "Closed Lost / Hold",
		}, titles)
		assert.Equal(t, buckets[0].ID, kv.DefaultBucketID)
		assert.Equal(t, buckets[len(buckets)-1].ID, kv.DoneBucketID)
	})

	t.Run("job_c2c creates 8 exact buckets", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()
		p := &Project{Title: "C2C Pipeline", ProjectType: ProjectTypeJobC2C}
		require.NoError(t, p.Create(s, u))
		require.NoError(t, s.Commit())

		assert.Equal(t, ProjectTypeJobC2C, p.ProjectType)
		titles, kv, buckets := bucketTitlesForKanban(t, p)
		assert.Equal(t, []string{
			"New / Intake", "Qualified / Matching", "Applied / Submitted", "Recruiter Screen",
			"Interviewing", "Offer / Negotiation", "Placed / Active Contract", "Closed / Passed",
		}, titles)
		assert.Equal(t, buckets[0].ID, kv.DefaultBucketID)
		assert.Equal(t, buckets[len(buckets)-1].ID, kv.DoneBucketID)
	})

	t.Run("invalid project_type returns HTTP 400 on create and update", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()
		bad := &Project{Title: "Bad", ProjectType: ProjectType("unknown_flow")}
		err := bad.Create(s, u)
		require.Error(t, err)
		require.True(t, IsErrInvalidProjectType(err))
		assert.Equal(t, http.StatusBadRequest, err.(ErrInvalidProjectType).HTTPError().HTTPCode)

		good := &Project{Title: "Good"}
		require.NoError(t, good.Create(s, u))
		good.ProjectType = ProjectType("bad_update")
		err = good.Update(s, u)
		require.Error(t, err)
		require.True(t, IsErrInvalidProjectType(err))
		assert.Equal(t, http.StatusBadRequest, err.(ErrInvalidProjectType).HTTPError().HTTPCode)
	})

	t.Run("updating project_type is non-destructive and omitted preserves stored type", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()
		p := &Project{Title: "Mutable Type"}
		require.NoError(t, p.Create(s, u))
		require.NoError(t, s.Commit())

		beforeTitles, _, beforeBuckets := bucketTitlesForKanban(t, p)

		s2 := db.NewSession()
		defer s2.Close()
		upd := &Project{ID: p.ID, Title: p.Title, ProjectType: ProjectTypeCustomer}
		require.NoError(t, upd.Update(s2, u))
		require.NoError(t, s2.Commit())
		assert.Equal(t, ProjectTypeCustomer, upd.ProjectType)

		afterTitles, _, afterBuckets := bucketTitlesForKanban(t, p)
		assert.Equal(t, beforeTitles, afterTitles, "editing project_type must not alter existing buckets")
		require.Len(t, afterBuckets, len(beforeBuckets))
		for i := range beforeBuckets {
			assert.Equal(t, beforeBuckets[i].ID, afterBuckets[i].ID)
		}

		// Omitting project_type on subsequent update preserves customer.
		s3 := db.NewSession()
		defer s3.Close()
		partial := &Project{ID: p.ID, Title: "Renamed Without Type"}
		require.NoError(t, partial.Update(s3, u))
		require.NoError(t, s3.Commit())
		assert.Equal(t, ProjectTypeCustomer, partial.ProjectType)
	})
}

func TestProjectBatchedTeamsSummary(t *testing.T) {
	db.LoadAndAssertFixtures(t)
	u1 := &user.User{ID: 1}
	u2 := &user.User{ID: 2}

	s := db.NewSession()
	defer s.Close()

	p := &Project{Title: "Shared Project", ProjectType: ProjectTypeCustomer}
	require.NoError(t, p.Create(s, u1))
	pNoTeams := &Project{Title: "Solo Project"}
	require.NoError(t, pNoTeams.Create(s, u1))

	team := &Team{Name: "Alpha Delivery", CreatedByID: u1.ID}
	_, err := s.Insert(team)
	require.NoError(t, err)
	_, err = s.Insert(&TeamMember{TeamID: team.ID, UserID: u1.ID, Admin: true})
	require.NoError(t, err)
	_, err = s.Insert(&TeamProject{TeamID: team.ID, ProjectID: p.ID, Permission: PermissionWrite})
	require.NoError(t, err)
	// Share project directly with u2 (not a member of private team Alpha Delivery).
	_, err = s.Insert(&ProjectUser{ProjectID: p.ID, UserID: u2.ID, Permission: PermissionRead})
	require.NoError(t, err)
	require.NoError(t, s.Commit())

	s2 := db.NewSession()
	defer s2.Close()
	res, _, _, err := (&Project{}).ReadAll(s2, u1, "", 1, 50)
	require.NoError(t, err)
	projects := res.([]*Project)
	byID := map[int64]*Project{}
	for _, item := range projects {
		byID[item.ID] = item
	}
	require.Contains(t, byID, p.ID)
	require.Contains(t, byID, pNoTeams.ID)
	assert.Equal(t, []ProjectTeamSummary{{ID: team.ID, Name: "Alpha Delivery", Permission: PermissionWrite}}, byID[p.ID].Teams)
	assert.NotNil(t, byID[pNoTeams.ID].Teams)
	assert.Empty(t, byID[pNoTeams.ID].Teams)

	// Verify exact JSON contract for #1849 (project_type + teams array).
	raw, err := json.Marshal(byID[p.ID])
	require.NoError(t, err)
	assert.Contains(t, string(raw), `"project_type":"customer"`)
	assert.Contains(t, string(raw), `"name":"Alpha Delivery"`)
	rawSolo, err := json.Marshal(byID[pNoTeams.ID])
	require.NoError(t, err)
	assert.Contains(t, string(rawSolo), `"teams":[]`)

	// Non-member u2 can read the project, but private team details must not leak.
	s3 := db.NewSession()
	defer s3.Close()
	p2 := &Project{ID: p.ID}
	require.NoError(t, p2.ReadOne(s3, u2))
	assert.Empty(t, p2.Teams)
}
