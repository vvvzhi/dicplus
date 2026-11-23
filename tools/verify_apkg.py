"""独立校验 .apkg（不依赖 Node 代码）。用法: python tools/verify_apkg.py bargain.apkg"""
import json
import os
import sqlite3
import sys
import tempfile
import zipfile

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def main(path):
    z = zipfile.ZipFile(path)
    print("zip entries :", z.namelist())
    print("testzip     :", z.testzip())
    assert "collection.anki2" in z.namelist(), "缺少 collection.anki2"

    d = tempfile.mkdtemp()
    db_path = os.path.join(d, "c.anki2")
    try:
        with open(db_path, "wb") as f:
            f.write(z.read("collection.anki2"))

        c = sqlite3.connect(db_path)
        try:
            print("integrity   :", c.execute("pragma integrity_check").fetchone()[0])

            tables = [
                r[0]
                for r in c.execute(
                    "select name from sqlite_master where type='table' order by name"
                )
            ]
            print("tables      :", tables)

            ver, crt = c.execute("select ver, crt from col").fetchone()
            print("col ver/crt :", ver, crt)

            n = c.execute("select count(*) from notes").fetchone()[0]
            k = c.execute("select count(*) from cards").fetchone()[0]
            print("notes/cards :", n, k)

            models = json.loads(c.execute("select models from col").fetchone()[0])
            mdl = list(models.values())[0]
            print("model       :", mdl["name"], "| type", mdl["type"], "| tmpl", len(mdl["tmpls"]))
            print("fields      :", [f["name"] for f in mdl["flds"]])
            print("req         :", mdl["req"])

            decks = json.loads(c.execute("select decks from col").fetchone()[0])
            print("decks       :", [x["name"] for x in decks.values()])

            print("\nnotes by due:")
            q = (
                "select c.due, c.type, c.queue, n.sfld, n.tags, n.flds, n.csum"
                " from notes n join cards c on c.nid = n.id order by c.due"
            )
            for due, ctype, queue, sfld, tags, flds, csum in c.execute(q):
                fields = flds.split("\x1f")
                print(f"  due={due} type={ctype} queue={queue} sfld={sfld!r} csum={csum}")
                print(f"    tags={tags!r}")
                print(f"    front={fields[2][:50]!r} -> answer={fields[3]!r}")
                assert len(fields) == len(mdl["flds"]), "字段数与模型不符"
                assert csum > 0, "csum 必须非零"

            guids = [r[0] for r in c.execute("select guid from notes")]
            assert len(guids) == len(set(guids)), "guid 重复"
            print("\nall assertions passed")
        finally:
            c.close()  # Windows 上必须先关闭才能删文件
    finally:
        try:
            os.unlink(db_path)
        except OSError:
            pass
        try:
            os.rmdir(d)
        except OSError:
            pass


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "bargain.apkg")
