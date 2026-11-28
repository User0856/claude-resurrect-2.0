// Compiled stand-in for `claude`, same behavior as tests/fixtures/fake-claude.
// macOS hides the environment of Apple's own binaries (like /usr/bin/perl)
// from `ps -E`; real Claude Code is not one of them, and neither is this, so
// tests that depend on environment variables (GNU screen's STY) use it.
//   cc -o fake-claude-bin tests/fixtures/fake-claude.c
#include <errno.h>
#include <limits.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <unistd.h>

static void mkdirs(const char *path) {
  char buf[PATH_MAX];
  snprintf(buf, sizeof buf, "%s", path);
  for (char *p = buf + 1; *p; p++) {
    if (*p == '/') { *p = 0; mkdir(buf, 0755); *p = '/'; }
  }
  mkdir(buf, 0755);
}

static void json_escape(FILE *f, const char *s) {
  for (; *s; s++) {
    if (*s == '"' || *s == '\\') fputc('\\', f);
    fputc(*s, f);
  }
}

static void bye(int sig) { (void)sig; _exit(0); }

int main(int argc, char **argv) {
  const char *config = getenv("CLAUDE_CONFIG_DIR");
  if (!config) { fprintf(stderr, "fake-claude: CLAUDE_CONFIG_DIR not set\n"); return 1; }
  const char *session = NULL;
  int resumed = 0;
  for (int i = 1; i < argc; i++) {
    if ((!strcmp(argv[i], "--resume") || !strcmp(argv[i], "-r")) && i + 1 < argc) { session = argv[++i]; resumed = 1; }
    else if (!strcmp(argv[i], "--session-id") && i + 1 < argc) session = argv[++i];
  }
  struct timeval tv;
  gettimeofday(&tv, NULL);
  char fresh[64];
  if (!session) { snprintf(fresh, sizeof fresh, "fresh-%d-%ld", getpid(), (long)tv.tv_sec); session = fresh; }
  char cwd[PATH_MAX];
  if (!getcwd(cwd, sizeof cwd)) return 1;

  char path[PATH_MAX], tmp[PATH_MAX], enc[PATH_MAX];
  snprintf(path, sizeof path, "%s/sessions", config);
  mkdirs(path);
  snprintf(enc, sizeof enc, "%s", cwd);
  for (char *p = enc; *p; p++) {
    if (!((*p >= 'a' && *p <= 'z') || (*p >= 'A' && *p <= 'Z') || (*p >= '0' && *p <= '9'))) *p = '-';
  }
  snprintf(path, sizeof path, "%s/projects/%s", config, enc);
  mkdirs(path);
  if (!resumed) {
    snprintf(path, sizeof path, "%s/projects/%s/%s.jsonl", config, enc, session);
    FILE *t = fopen(path, "a");
    if (t) { fputs("{}\n", t); fclose(t); }
  }

  long long ms = (long long)tv.tv_sec * 1000 + tv.tv_usec / 1000;
  snprintf(tmp, sizeof tmp, "%s/sessions/%d.json.tmp", config, getpid());
  snprintf(path, sizeof path, "%s/sessions/%d.json", config, getpid());
  FILE *j = fopen(tmp, "w");
  if (!j) return 1;
  fprintf(j, "{\"pid\":%d,\"sessionId\":\"", getpid()); json_escape(j, session);
  fputs("\",\"cwd\":\"", j); json_escape(j, cwd);
  fprintf(j, "\",\"startedAt\":%lld,\"kind\":\"interactive\",\"name\":\"fake-", ms); json_escape(j, session);
  fputs("\",\"version\":\"fake\"}", j);
  fclose(j);
  rename(tmp, path);

  snprintf(path, sizeof path, "%s/invocations.log", config);
  FILE *log = fopen(path, "a");
  if (log) {
    fprintf(log, "%d|%s|", getpid(), cwd);
    for (int i = 1; i < argc; i++) fprintf(log, "%s%s", i > 1 ? " " : "", argv[i]);
    fputc('\n', log);
    fclose(log);
  }

  signal(SIGTERM, bye); signal(SIGHUP, bye); signal(SIGINT, bye);
  for (;;) pause();
}
