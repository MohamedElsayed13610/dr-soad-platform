"""P-SEC part 4 (docs/dr-soad/SECURITY.md): fewer requests and fewer queries per request."""

from tests.test_query_counts import count_queries


def test_branding_is_revalidated_with_an_etag(client, admin_client):
    first = client.get("/api/v1/public/branding")
    assert first.status_code == 200
    etag = first.headers["etag"]
    assert first.headers["cache-control"] == "public, no-cache"
    assert first.json()["display_name"]

    unchanged = client.get("/api/v1/public/branding", headers={"if-none-match": etag})
    assert unchanged.status_code == 304 and unchanged.content == b""

    assert admin_client.put("/api/v1/admin/settings/appearance", json={"theme_key": "plum_sky"}).status_code == 200
    changed = client.get("/api/v1/public/branding", headers={"if-none-match": etag})
    assert changed.status_code == 200 and changed.headers["etag"] != etag


def test_group_list_queries_do_not_grow_with_groups(admin_client, engine):
    def list_count() -> int:
        with count_queries(engine) as statements:
            assert admin_client.get("/api/v1/admin/groups").status_code == 200
        return len(statements)

    for n in range(2):
        assert admin_client.post("/api/v1/admin/groups", json={"name": f"Group {n}", "track": "est", "stage": "basics"}).status_code == 201
    two = list_count()
    for n in range(2, 8):
        assert admin_client.post("/api/v1/admin/groups", json={"name": f"Group {n}", "track": "est", "stage": "basics"}).status_code == 201
    eight = list_count()
    print(f"\n[query-count] /admin/groups: 2 groups={two}, 8 groups={eight}")
    assert eight == two <= 6


def test_authentication_is_one_query(admin_client, engine):
    with count_queries(engine) as statements:
        assert admin_client.get("/api/v1/auth/me").status_code == 200
    # users + auth_sessions in one statement (was two); /auth/me may then load the admin profile.
    assert sum("FROM users" in s for s in statements) == 1
    assert not any(s.lstrip().startswith("SELECT auth_sessions") for s in statements)


def test_student_home_does_not_refetch_what_it_already_loaded(admin_client, client, db_session, engine):
    from tests.test_query_counts import _login_student, _student_with_exams

    student, exams = _student_with_exams(admin_client, db_session, "TA-071001", 2)
    student_client = _login_student(client, student.student_code)
    attempt_id = student_client.post(f"/api/v1/me/exams/{exams[0]['id']}/start").json()["attempt_id"]
    assert student_client.post(f"/api/v1/me/attempts/{attempt_id}/submit", json={"client_seq": 1, "answers": []}).status_code == 200

    with count_queries(engine) as statements:
        dash = student_client.get("/api/v1/me/dashboard")
    assert dash.status_code == 200
    body = dash.json()
    print(f"\n[query-count] GET /me/dashboard: {len(statements)} statements")
    # Course titles come from the course cards; the recent result joins its exam title.
    assert body["next_session"]["course_title"] == "Course TA-071001"
    assert body["recent_results"][0]["exam_title"] == "Exam 0"
    assert not any("SELECT courses.id, courses.title" in s for s in statements), statements
    assert not any(s.lstrip().startswith("SELECT exams.id, exams.title") for s in statements), statements
    assert sum("FROM group_memberships" in s for s in statements) == 1, statements
    # 19 after P-SEC part 4, + 3 for the P1 group points card (group, standings, week snapshot),
    # + 1 for R6 «كمّل» (the stage's lessons with her watches, in one query).
    assert len(statements) <= 23, len(statements)
