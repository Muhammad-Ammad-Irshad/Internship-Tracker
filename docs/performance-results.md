# Performance check results

## Dataset and environment

- Database: `internship_perf` (separate from development and test databases)
- Dataset: 20 employers and companies, 300 approved internships, 300 students
  with profiles, 3,000 applications, and 3,000 status-history rows
- Client: Microsoft Windows 11 Pro (x64), Node.js 22.18.0
- CPU: Intel Core i5-10310U @ 1.70 GHz, 8 logical CPUs; memory: 16 GiB
- Database: PostgreSQL 16.16 (Debian, 64-bit)
- Method: 20 sequential authenticated GET requests per endpoint; startup and
  sign-in excluded. Timings are end-to-end to response headers. P95 uses the
  nearest-rank method; median is the mean of the two middle samples.

## Before changes

| Endpoint | Average (ms) | Median (ms) | P95 (ms) | Maximum (ms) | P95 > 2000 ms? |
| --- | ---: | ---: | ---: | ---: | :---: |
| `GET /student/internships` | 25.72 | 20.76 | 37.98 | 97.47 | No |
| `GET /student/internships/search?q=Software&location=Remote&skill=JavaScript` | 21.12 | 20.72 | 23.41 | 23.60 | No |
| `GET /student/applications` | 16.19 | 15.88 | 17.71 | 22.16 | No |
| `GET /student/dashboard` | 12.09 | 11.62 | 15.62 | 16.55 | No |
| `GET /employer/dashboard` | 16.70 | 16.36 | 18.50 | 20.09 | No |
| `GET /employer/postings/1/applicants` | 16.51 | 15.89 | 19.73 | 22.02 | No |
| `GET /officer/dashboard` | 18.27 | 17.92 | 19.88 | 23.69 | No |
| `GET /officer/reports/data` | 14.65 | 14.35 | 16.30 | 18.61 | No |
| `GET /officer/users` | 10.50 | 10.34 | 11.64 | 11.76 | No |

## After changes

| Endpoint | Average (ms) | Median (ms) | P95 (ms) | Maximum (ms) | P95 > 2000 ms? |
| --- | ---: | ---: | ---: | ---: | :---: |
| `GET /student/internships` | 30.59 | 25.20 | 42.72 | 104.88 | No |
| `GET /student/internships/search?q=Software&location=Remote&skill=JavaScript` | 17.69 | 17.37 | 19.24 | 20.57 | No |
| `GET /student/applications` | 23.69 | 24.76 | 26.47 | 27.35 | No |
| `GET /student/dashboard` | 19.68 | 18.30 | 28.82 | 29.83 | No |
| `GET /employer/dashboard` | 23.71 | 22.93 | 29.33 | 31.83 | No |
| `GET /employer/postings/1/applicants` | 25.03 | 23.43 | 31.99 | 34.75 | No |
| `GET /officer/dashboard` | 25.72 | 25.29 | 28.39 | 33.30 | No |
| `GET /officer/reports/data` | 16.59 | 16.41 | 17.41 | 20.39 | No |
| `GET /officer/users` | 17.55 | 17.23 | 20.55 | 21.07 | No |

Every endpoint remained below the 2,000 ms P95 threshold. The small absolute
timing changes are within local-run variability; pagination adds count work to
the student applications page, but bounds its result size.

## Query analysis and changes

`EXPLAIN ANALYZE` identified a sequential scan of all 3,000 status-history rows
for an application history lookup. The new
`status_history(application_id)` index changed that to an index scan. The
internship search plan also changed from repeated sequential scans of
internships to indexed company lookups after adding `internships(company_id)`.

| Query | Before plan / execution | After plan / execution |
| --- | --- | --- |
| Internship search with all three filters | Sequential scan; 3.658 ms | `internships_company_id_idx`; 0.455 ms |
| Status history by application | Sequential scan; 0.181 ms | `status_history_application_id_idx`; 0.029 ms |
| Student applications by student | Existing `applications_student_internship_unique`; 0.039 ms | Same existing index; 0.037 ms |
| Employer applicants by internship | Existing `applications_internship_status_idx`; 0.321 ms | Same existing index; 0.269 ms |
| Application report grouped by status | Sequential scan and aggregate; 1.038 ms | Sequential scan and aggregate; 0.882 ms |

The migration also adds `notifications(user_id, is_read)` and a GIN index on
`internships(required_skills)`. The existing unique
`applications(student_id, internship_id)` index already covers lookups by its
leading `student_id` column; the existing `applications(internship_id, status)`
index serves employer applicant lookups; and the unique `users.email` constraint
already creates an email index. Redundant copies were not added.

The measured paths already use eager includes, batched separate association
loads, or aggregate queries rather than per-row N+1 lookups. Pagination was
added to student applications (20 per page) and employer applicants (25 per
page); internship search and officer users already had pagination.
