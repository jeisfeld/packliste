"""List and exchange checks, exercised by the authenticated HTTP test runner."""
import copy
import json
from urllib.parse import urlencode

ENDPOINT = "api/lists.php"


def post(browser, action, expected=200, **fields):
    return browser.call(ENDPOINT, {"action": action, **fields}, expected=expected)


def overview(browser):
    response = browser.call(ENDPOINT)
    browser.csrf = response["csrf"]
    return response["lists"]


def detail(browser, list_id, expected=200):
    response = browser.call(ENDPOINT + "?" + urlencode({"list": list_id}), expected=expected)
    return response.get("list")


def export(browser, kind, list_id=None, expected=200):
    parameters = {"export": kind}
    if list_id is not None:
        parameters["list"] = list_id
    return browser.call(ENDPOINT + "?" + urlencode(parameters), expected=expected)


def edit_checks(admin, member, second_session):
    list_id = post(admin, "create-list", name="Reise")["id"]
    spare = post(admin, "create-list", name="Tagesausflug")["id"]
    post(admin, "move-list", list=spare, direction="up")
    assert [entry["id"] for entry in overview(second_session)] == [spare, list_id]
    post(admin, "move-list", list=list_id, direction="before", target=spare)
    assert [entry["id"] for entry in overview(second_session)] == [list_id, spare]
    post(admin, "rename-list", list=list_id, name="Urlaub")
    post(admin, "create-category", list=list_id, name="Kleidung")
    post(admin, "create-category", list=list_id, name="Technik")
    clothing, tech = detail(admin, list_id)["categories"]
    post(admin, "move-category", list=list_id, category=tech["id"], direction="before", target=clothing["id"])
    post(admin, "rename-category", list=list_id, category=tech["id"], name="Elektronik")
    assert [group["name"] for group in detail(second_session, list_id)["categories"]] == ["Elektronik", "Kleidung"]
    for name in ("Zelt", "Birne", "äpfel", "Apfel", "BANANE"):
        post(admin, "create-item", list=list_id, category=clothing["id"], name=name, quantity=2, note="Zwei 🎒")
    current = detail(second_session, list_id)
    assert [row["name"] for row in current["categories"][1]["items"]] == ["Apfel", "äpfel", "BANANE", "Birne", "Zelt"]
    item = current["categories"][1]["items"][0]
    post(admin, "edit-item", list=list_id, item=item["id"], category=tech["id"], name="Adapter", quantity=3)
    post(admin, "pack-item", list=list_id, item=item["id"], packed=True)
    post(admin, "pack-item", list=list_id, item=item["id"], packed=False)
    assert detail(second_session, list_id)["categories"][0]["items"][0]["packed"] is False
    post(admin, "pack-item", list=list_id, item=item["id"], packed=True)
    assert int(overview(second_session)[0]["packed"]) == 1
    revision = detail(second_session, list_id)["revision"]
    post(admin, "pack-item", list=list_id, item=item["id"], packed=True)
    assert detail(second_session, list_id)["revision"] == revision
    poll_path = ENDPOINT + "?" + urlencode({"list": list_id, "revision": revision})
    unchanged = second_session.call(poll_path)
    assert unchanged["unchanged"] is True and "list" not in unchanged
    post(admin, "pack-item", list=list_id, item=item["id"], packed=False)
    updated = second_session.call(poll_path)["list"]
    assert updated["revision"] > revision and updated["categories"][0]["items"][0]["packed"] is False
    post(admin, "pack-item", list=list_id, item=item["id"], packed=True)

    member_list = post(member, "create-list", name="Nur für mich")["id"]
    post(member, "create-category", list=member_list, name="Privat")
    member_group = detail(member, member_list)["categories"][0]["id"]
    assert [entry["id"] for entry in overview(member)] == [member_list]
    assert member_list not in [entry["id"] for entry in overview(admin)]
    detail(member, list_id, 404)
    member.call(poll_path, expected=404)
    detail(admin, member_list, 404)
    export(member, "json", list_id, 404)
    export(admin, "csv", member_list, 404)
    post(member, "delete-list", 404, list=list_id)
    post(admin, "rename-category", 404, list=list_id, category=member_group, name="Fremd")
    post(member, "delete-item", 404, list=member_list, item=item["id"])
    post(admin, "edit-item", 404, list=list_id, item=item["id"], category=member_group, name="Fremd")
    member.call(ENDPOINT, {"action": "create-list", "name": "Ohne CSRF"}, csrf=False, expected=403)
    assert len(overview(member)) == 1

    clone = post(admin, "duplicate-list", list=list_id, name="Kopie")["id"]
    duplicate = detail(admin, clone)
    source = detail(admin, list_id)
    assert duplicate["id"] != source["id"]
    assert [group["name"] for group in duplicate["categories"]] == [group["name"] for group in source["categories"]]
    for copied, original in zip(duplicate["categories"], source["categories"]):
        assert copied["id"] != original["id"]
        assert [row["name"] for row in copied["items"]] == [row["name"] for row in original["items"]]
        for new_item, old_item in zip(copied["items"], original["items"]):
            assert new_item["id"] != old_item["id"] and not new_item["packed"]
            assert (new_item["quantity"], new_item["note"]) == (old_item["quantity"], old_item["note"])
    assert source["categories"][0]["items"][0]["packed"]
    post(admin, "reset-list", list=list_id)
    after = detail(second_session, list_id)
    assert after["revision"] > source["revision"]
    assert not after["categories"][0]["items"][0]["packed"]
    assert after["categories"][0]["items"][0]["quantity"] == 3
    post(admin, "delete-item", list=list_id, item=item["id"])
    assert detail(admin, list_id)["categories"][0]["items"] == []
    post(admin, "delete-category", list=list_id, category=clothing["id"])
    assert [group["name"] for group in detail(admin, list_id)["categories"]] == ["Elektronik"]
    post(admin, "delete-list", list=clone)
    detail(admin, clone, 404)


def organization_checks(admin, member):
    source = post(admin, "create-list", name="Quelle")["id"]
    target = post(admin, "create-list", name="Ziel")["id"]
    other = overview(member)[0]["id"]
    other_group = detail(member, other)["categories"][0]["id"]
    for name in (" Kleidung ", "Andere Gruppe"):
        post(admin, "create-category", list=source, name=name)
    post(admin, "create-category", list=target, name="KLEIDUNG")
    original, alternative = detail(admin, source)["categories"]
    dest = detail(admin, target)["categories"][0]

    post(admin, "create-item", list=source, category=original["id"], name="Mütze", quantity=2, note="Warme Variante")
    item = detail(admin, source)["categories"][0]["items"][0]
    post(admin, "pack-item", list=source, item=item["id"], packed=True)
    conflict = post(admin, "create-item", 409, list=source, category=alternative["id"], name=" MÜTZE ")
    assert [(match["id"], match["category_id"]) for match in conflict["matches"]] == [(item["id"], original["id"])]
    assert detail(admin, source)["categories"][1]["items"] == []
    post(admin, "create-item", list=source, category=alternative["id"], name="MÜTZE", moveExisting=item["id"])
    moved = detail(admin, source)["categories"][1]["items"][0]
    assert (moved["id"], moved["quantity"], moved["note"], moved["packed"]) == (item["id"], 2, "Warme Variante", True)
    post(admin, "move-item", list=source, item=item["id"], category=original["id"])
    post(admin, "move-item", 404, list=source, item=item["id"], category=other_group)

    post(admin, "create-item", list=source, category=alternative["id"], name="mütze", allowDuplicate=True)
    duplicated = detail(admin, source)["duplicates"]
    assert len(duplicated) == 1
    assert {match["category"] for match in duplicated[0]} == {" Kleidung ", "Andere Gruppe"}
    post(admin, "create-item", 409, list=source, category=original["id"], name="Mütze")

    post(admin, "copy-item", list=source, item=item["id"], targetList=target, targetCategory=dest["id"])
    copied = detail(admin, target)["categories"][0]["items"][0]
    assert copied["id"] != item["id"]
    assert (copied["quantity"], copied["note"], copied["packed"]) == (2, "Warme Variante", False)
    post(admin, "copy-item", 409, list=source, item=item["id"], targetList=target)
    assert len(detail(admin, target)["categories"]) == 1
    post(admin, "copy-item", 404, list=source, item=item["id"], targetList=other, targetCategory=other_group)
    post(admin, "copy-item", 404, list=source, item=item["id"], targetList=target, targetCategory=other_group)
    post(admin, "copy-category", 404, list=source, category=other_group, targetList=target)
    post(admin, "copy-category", 404, list=source, category=original["id"], targetList=other)
    post(admin, "copy-category", list=source, category=original["id"], targetList=target)
    groups = detail(admin, target)["categories"]
    assert len(groups) == 2 and groups[1]["id"] != original["id"]
    assert groups[1]["items"][0]["note"] == item["note"] and not groups[1]["items"][0]["packed"]
    copied_group_item = groups[1]["items"][0]["id"]
    post(admin, "copy-item", list=source, item=item["id"], targetList=target, targetCategory=dest["id"], allowDuplicate=True)

    catalog = detail(admin, "all")
    assert catalog["id"] == "all"
    unified = next(group for group in catalog["categories"] if group["name"].strip().lower() == "kleidung")
    hat = next(entry for entry in unified["items"] if entry["name"].lower() == "mütze")
    assert {occurrence["list"] for occurrence in hat["sources"]} == {source, target}
    assert [occurrence["packed"] for occurrence in hat["sources"]].count(True) == 1
    assert len(hat["sources"]) == 4 and hat["packed"] is False
    assert sum(entry["name"].lower() == "mütze" for entry in unified["items"]) == 1
    assert any(group["name"] == "Andere Gruppe" and group["items"][0]["name"] == "mütze" for group in catalog["categories"])
    assert "Warme Variante" not in json.dumps(detail(member, "all"))
    assert all(occurrence["item"] for occurrence in hat["sources"])
    report = admin.call(ENDPOINT + "?report=duplicates")["duplicates"]
    found = next(entry for entry in report if entry["name"].lower() == "mütze")
    assert {row["list"] for row in found["sources"]} == {source, target}
    assert {row["category"].strip().lower() for row in found["sources"]} == {"kleidung", "andere gruppe"}
    assert member.call(ENDPOINT + "?report=duplicates")["duplicates"] == []

    def suggestions(browser, kind, prefix):
        query = urlencode({"suggest": kind, "prefix": prefix})
        return browser.call(ENDPOINT + "?" + query)["suggestions"]

    assert [name.lower() for name in suggestions(admin, "item", "MÜ")] == ["mütze"]
    assert suggestions(admin, "item", "ütze") == []
    assert suggestions(admin, "item", "%") == []
    assert [name.lower() for name in suggestions(admin, "category", "kle")] == ["kleidung"]
    assert suggestions(member, "item", "Mü") == []
    post(admin, "delete-list", 404, list="all")

    empty = post(admin, "create-list", name="Leeres Ziel")["id"]
    post(admin, "copy-item", list=source, item=item["id"], targetList=empty)
    new_group = detail(admin, empty)["categories"][0]
    assert new_group["name"] == original["name"] and new_group["items"][0]["name"] == item["name"]
    post(admin, "pack-item", list=target, item=copied_group_item, packed=True)
    post(admin, "reset-list", list=target)
    assert detail(admin, source)["categories"][0]["items"][0]["packed"] is True


def exchange_checks(browser, execute_sql):
    original = {
        "schemaVersion": 1,
        "lists": [
            {"name": " Rucksack ", "categories": [
                {"name": "Übernachtung", "items": [
                    {"name": "Äpfel", "quantity": 3, "note": "'mehr, \"bitte\"\r\n🍎", "packed": True},
                    {"name": "=Typ", "quantity": 1, "note": " +Text", "packed": False},
                ]},
                {"name": "Leer", "items": []},
                {"name": "Leer", "items": []},
            ]},
            {"name": " Rucksack ", "categories": []},
        ],
    }
    data = {"format": "json", "content": json.dumps(original), "reset": False}
    before = len(overview(browser))
    preview = post(browser, "preview-import", **data)
    assert preview["missingPacked"] == 0
    assert preview["preview"][0]["groups"][0]["packed"] == 1
    assert len(overview(browser)) == before
    post(browser, "import", 409, **(data | {"reset": True}), receipt=preview["receipt"])

    broken = copy.deepcopy(original)
    broken["lists"][1]["categories"] = [{"name": "Ungültig", "items": [{"name": "Defekt", "quantity": -1}]}]
    post(browser, "preview-import", 422, format="json", content=json.dumps(broken))
    post(browser, "import", 422, format="json", content=json.dumps(broken), receipt=preview["receipt"])
    post(browser, "preview-import", 422, format="json", content='{"schemaVersion":2,"lists":[]}')
    post(browser, "preview-import", 422, format="csv",
         content='type,list_index,category_index,list,category,name,quantity,packed,note\nlist,1,,"Offen bleibt,,,')
    assert len(overview(browser)) == before

    # A storage failure after the first list must roll back the entire import.
    rollback_data = copy.deepcopy(original)
    rollback_data["lists"][1]["name"] = "Rollback"
    rollback_request = data | {"content": json.dumps(rollback_data)}
    rollback_receipt = post(browser, "preview-import", **rollback_request)["receipt"]
    execute_sql("""CREATE TRIGGER packing_test_reject BEFORE INSERT ON packing_lists FOR EACH ROW
        BEGIN IF NEW.name = 'Rollback' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Test rollback'; END IF; END""")
    try:
        post(browser, "import", 500, **rollback_request, receipt=rollback_receipt)
        assert len(overview(browser)) == before
    finally:
        execute_sql("DROP TRIGGER packing_test_reject")

    ids = post(browser, "import", 201, **data, receipt=preview["receipt"])["ids"]
    assert len(ids) == 2 and ids[0] != ids[1]
    result = export(browser, "json")
    assert len(result["lists"]) == before + 2
    assert [entry["name"] for entry in result["lists"][-2:]] == [" Rucksack ", " Rucksack "]
    selected = export(browser, "json", ids[0])
    groups = selected["lists"][0]["categories"]
    assert [group["name"] for group in groups] == ["Übernachtung", "Leer", "Leer"]
    assert {row["name"]: row for row in groups[0]["items"]} == {row["name"]: row for row in original["lists"][0]["categories"][0]["items"]}
    assert "owner_id" not in json.dumps(selected)
    csv_content = export(browser, "csv", ids[0]).decode()
    assert "'=Typ" in csv_content
    csv_data = {"format": "csv", "content": "\ufeff" + csv_content}
    csv_preview = post(browser, "preview-import", **csv_data)
    csv_ids = post(browser, "import", 201, **csv_data, receipt=csv_preview["receipt"])["ids"]
    assert export(browser, "json", csv_ids[0]) == selected

    unknown = copy.deepcopy(original)
    del unknown["lists"][0]["categories"][0]["items"][0]["packed"]
    unknown_data = {"format": "json", "content": json.dumps(unknown), "reset": True}
    unknown_preview = post(browser, "preview-import", **unknown_data)
    assert unknown_preview["missingPacked"] == 1
    assert unknown_preview["preview"][0]["groups"][0]["packed"] == 0
    reset_ids = post(browser, "import", 201, **unknown_data, receipt=unknown_preview["receipt"])["ids"]
    assert not any(row["packed"] for row in detail(browser, reset_ids[0])["categories"][0]["items"])


def run_packing_checks(browser_factory, admin, member, execute_sql, admin_password):
    admin.state()
    member.state()
    second = browser_factory()
    second.login("admin_test", admin_password, remember=False)
    edit_checks(admin, member, second)
    organization_checks(admin, member)
    exchange_checks(member, execute_sql)
    print("Listen-, Eigentümer- und Datenaustauschtests bestanden")
