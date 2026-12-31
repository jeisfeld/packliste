"""HTTP-Integrationstest. Benötigt eine neue, leere lokale Testdatenbank."""
import http.cookiejar
import json
import os
import shutil
from pathlib import Path
import socket
import subprocess
import tempfile
import sys
import time
import urllib.error
import urllib.request

from packing import run_packing_checks

PROJECT = Path(__file__).resolve().parents[1]
ADMIN_PASSWORD = "Admin Testkonto 482!"
USER_PASSWORD = "Benutzer Testkonto 135!"
NEW_PASSWORD = "Neues Testpasswort 951!"
ENV = {**os.environ, "PACKLISTE_CONFIG": os.environ["PACKLISTE_TEST_CONFIG"]}


class Browser:
    def __init__(self):
        self.cookies = http.cookiejar.CookieJar()
        self.client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cookies))
        self.csrf = ""

    def call(self, path, body=None, expected=200, csrf=True):
        headers = {"X-CSRF-Token": self.csrf} if csrf and self.csrf else {}
        if body is not None:
            headers["Content-Type"] = "application/json"
            body = json.dumps(body).encode()
        request = urllib.request.Request(BASE + path, data=body, headers=headers)
        try:
            response = self.client.open(request, timeout=4)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            content = response.read()
            assert response.status == expected, (path, response.status, expected, content)
            if response.headers.get_content_type() == "application/json":
                return json.loads(content)
            return content

    def state(self):
        state = self.call("api/index.php")
        self.csrf = state["csrf"]
        return state

    def action(self, action, expected=200, csrf=True, **fields):
        return self.call("api/index.php", {"action": action, **fields}, expected=expected, csrf=csrf)

    def cookie(self, cookie_type):
        return next(cookie for cookie in self.cookies if cookie.name.startswith("packliste_" + cookie_type))

    def close_session(self):
        cookie = self.cookie("session")
        self.cookies.clear(cookie.domain, cookie.path, cookie.name)

    def login(self, username, password, remember=True, expected=200):
        self.state()
        self.action("login", expected, username=username, password=password, remember=remember)


def run_checks():
    admin = Browser()
    assert b"Meine Packlisten" in admin.call("")
    assert b"fetch('api/index.php'" in admin.call("assets/app.js")
    admin.call("favicon.svg")
    admin.call("assets/icons/icon-192.png")
    manifest = json.loads(admin.call("manifest.webmanifest"))
    assert manifest["start_url"] == manifest["scope"] == "./"
    assert manifest["display"] == "standalone"
    for icon in manifest["icons"]:
        admin.call(icon["src"])
    assert b"self.registration.scope" in admin.call("service-worker.js")
    assert b"assets/offline.js" in admin.call("app.html")
    admin.call("../db_config.php", expected=404)
    admin.call("database/001_users.sql", expected=404)
    admin.call("lib/database.php", expected=404)
    assert admin.state()["user"] is None
    admin.action("create-account", 401, username="person", password=USER_PASSWORD)
    admin.action("login", 403, csrf=False, username="admin_test", password=ADMIN_PASSWORD)
    prior = admin.cookie("session").value
    admin.login("admin_test", ADMIN_PASSWORD, remember=False)
    assert admin.cookie("session").value != prior
    admin_state = admin.state()
    assert admin_state["user"]["role"] == "admin" and admin_state["offlineAccess"] is False
    admin.action("create-account", username="Person", password=USER_PASSWORD)
    admin.action("create-account", 409, username="person", password=USER_PASSWORD)

    member = Browser()
    member.login("person", USER_PASSWORD)
    member_state = member.state()
    assert "accounts" not in member_state and member_state["offlineAccess"] is True
    member.action("create-account", 403, username="other", password=USER_PASSWORD)
    member.action("set-active", 403, username="person", active=False)
    old_cookie = member.cookie("device")
    assert old_cookie.path == "/packliste/" and old_cookie.expires > time.time() + 179 * 86400
    assert old_cookie.has_nonstandard_attr("HttpOnly") and old_cookie.get_nonstandard_attr("SameSite") == "Lax"

    expiry_query = ("SELECT UNIX_TIMESTAMP(t.expires_at) FROM auth_tokens t "
                    "JOIN users u ON u.id = t.user_id WHERE u.username = 'person'")
    old_expiry = execute_sql(expiry_query)
    member.close_session()
    assert member.state()["user"]["username"] == "person"
    rotated = member.cookie("device")
    assert rotated.value != old_cookie.value
    # CookieJar interprets Max-Age against its own clock, which can cross a second boundary.
    assert abs(rotated.expires - old_cookie.expires) <= 1
    assert execute_sql(expiry_query) == old_expiry
    stale = Browser()
    stale.cookies.set_cookie(old_cookie)
    assert stale.state()["user"] is None

    sibling = Browser()
    sibling.cookies.set_cookie(rotated)
    assert sibling.state()["user"]["username"] == "person"
    member.action("logout")
    assert member.state()["user"] is None
    assert sibling.state()["user"] is None

    first, second = Browser(), Browser()
    first.login("person", USER_PASSWORD)
    second.login("person", USER_PASSWORD)
    first.state()
    first.action("change-password", 422, currentPassword="falsch", password=NEW_PASSWORD)
    first.action("change-password", currentPassword=USER_PASSWORD, password=NEW_PASSWORD)
    assert second.state()["user"] is None
    second.login("person", USER_PASSWORD, expected=401)
    second.login("person", NEW_PASSWORD)
    member.login("person", NEW_PASSWORD)
    admin.action("set-active", username="person", active=False)
    assert second.state()["user"] is None
    member.close_session()
    assert member.state()["user"] is None
    member.login("person", NEW_PASSWORD, expected=401)
    admin.action("set-active", username="admin_test", active=False, expected=404)
    admin.action("set-active", username="person", active=True)
    member.login("person", NEW_PASSWORD)
    run_packing_checks(Browser, admin, member, execute_sql, ADMIN_PASSWORD)

    for _ in range(8):
        stale.login("unbekannt", "ungeeignet", expected=401)
    stale.login("unbekannt", "ungeeignet", expected=429)

    # Make the stored token expire without waiting for the browser cookie.
    subprocess.run(
        ["php", "-r", """
        require 'web/lib/database.php';
        connect(configuration())->exec('UPDATE auth_tokens SET expires_at = UTC_TIMESTAMP()');
        """],
        cwd=PROJECT, env=ENV, check=True,
    )
    assert member.state()["user"] is None


def execute_sql(sql):
    # Use PDO's batch mode to execute the files as SQL imports.
    return subprocess.check_output(
        ["php", "-r", """
        require 'web/lib/database.php';
        $db = connect(configuration());
        $db->setAttribute(PDO::ATTR_EMULATE_PREPARES, true);
        $result = $db->query(stream_get_contents(STDIN));
        do {
            if ($result->columnCount() !== 0) {
                echo $result->fetchColumn();
            }
        } while ($result->nextRowset());
        """],
        cwd=PROJECT, env=ENV,
        input=sql.encode(),
    ).decode()


def import_sql(name, code=None):
    sql = (PROJECT / "database/shared-hosting" / name).read_text()
    if code is not None:
        sql = sql.replace("'HIER_CODE_EINTRAGEN'", f"'{code}'")
    return execute_sql(sql)

def run_setup_checks(code, replaced_code):
    browser = Browser()
    assert browser.state()["setupAvailable"] is True
    browser.action("setup-admin", 403, csrf=False, code=code, username="admin_test", password=ADMIN_PASSWORD)
    browser.action("setup-admin", 403, code=replaced_code, username="admin_test", password=ADMIN_PASSWORD)
    browser.action("setup-admin", 403, code=code.lower(), username="admin_test", password=ADMIN_PASSWORD)
    browser.action("setup-admin", 422, code=code, username="admin_test", password="kurz")
    browser.action("setup-admin", 201, code=code, username="admin_test", password=ADMIN_PASSWORD)
    assert browser.state()["setupAvailable"] is False
    browser.action("setup-admin", 409, code=code, username="second_admin", password=ADMIN_PASSWORD)
    import_sql("02-admin-code.sql", replaced_code)
    assert execute_sql("SELECT COUNT(*) FROM admin_setup") == "0"
    browser.call("private/access-check.txt", expected=404)
    browser.call("private/db_config.php", expected=404)


def main():
    php = ["php", str(PROJECT / "bin/setup.php")]
    shared_hosting = sys.argv[1:] == ["--shared-hosting"]
    if shared_hosting:
        generated = subprocess.check_output(["php", str(PROJECT / "bin/build-install-sql.php")])
        assert generated == (PROJECT / "database/shared-hosting/01-schema.sql").read_bytes()
        import_sql("01-schema.sql")
        import_sql("01-schema.sql")
        assert subprocess.check_output([*php, "migrate"], env=ENV) == b""
        import_sql("02-admin-code.sql")
        assert execute_sql("SELECT COUNT(*) FROM admin_setup") == "0"
        replaced_code = "Aa01" * 6
        code = "Bb02" * 6
        import_sql("02-admin-code.sql", replaced_code)
        import_sql("02-admin-code.sql", code)
        lifetime = execute_sql("SELECT TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), expires_at) FROM admin_setup")
        assert 86390 <= int(lifetime) <= 86400
    else:
        subprocess.run([*php, "migrate"], env=ENV, check=True)
        subprocess.run([*php, "migrate"], env=ENV, check=True)
        subprocess.run([*php, "admin", "admin_test"], input=ADMIN_PASSWORD + "\n", text=True, env=ENV, check=True)
        duplicate = subprocess.run([*php, "admin", "kein_admin"], input=ADMIN_PASSWORD + "\n", text=True,
                                   env=ENV, check=False, capture_output=True)
        assert duplicate.returncode == 1 and "bereits abgeschlossen" in duplicate.stderr
    with tempfile.TemporaryDirectory(prefix="packliste-test-") as directory:
        root = Path(directory) / "public"
        root.mkdir()
        if shared_hosting:
            staging = Path(directory) / "staging"
            (staging / "bin").mkdir(parents=True)
            router = staging / "bin/local-router.php"
            shutil.copyfile(PROJECT / "bin/local-router.php", router)
            shutil.copytree(PROJECT / "web", staging / "web",
                            ignore=lambda directory, names: set(names) - {".htaccess", "access-check.txt"}
                            if Path(directory).name == "private" else set())
            shutil.copyfile(ENV["PACKLISTE_CONFIG"], staging / "web/private/db_config.php")
            (root / "packliste").symlink_to(staging / "web", target_is_directory=True)
            server_env = {key: value for key, value in ENV.items() if key != "PACKLISTE_CONFIG"}
        else:
            router = PROJECT / "bin/local-router.php"
            (root / "packliste").symlink_to(PROJECT / "web", target_is_directory=True)
            server_env = ENV
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        global BASE
        BASE = f"http://127.0.0.1:{port}/packliste/"
        with (Path(directory) / "http.log").open("w+") as log:
            server = subprocess.Popen(
                ["php", "-d", f"session.save_path={directory}", "-S", f"127.0.0.1:{port}",
                 "-t", str(root), str(router)],
                env=server_env, stdout=log, stderr=log,
            )
            try:
                for _ in range(50):
                    try:
                        with socket.create_connection(("127.0.0.1", port), timeout=.2):
                            break
                    except OSError:
                        time.sleep(.05)
                if shared_hosting:
                    run_setup_checks(code, replaced_code)
                run_checks()
            except Exception:
                log.seek(0)
                print(log.read())
                raise
            finally:
                server.terminate()
                server.wait(timeout=5)
    print("HTTP-Integrationstest bestanden")


if __name__ == "__main__":
    main()
