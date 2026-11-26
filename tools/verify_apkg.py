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
    names = z.namelist()
    print("zip entries :", names)
    print("testzip     :", z.testzip())
    assert "collection.anki2" in names, "缺少 collection.anki2"
    assert "media" in names, "缺少 media 清单（没有音频时应是空对象 {}）"

    # ---- 媒体清单：编号条目必须真实存在，且不能把文件名当条目名 ----
    media = json.loads(z.read("media").decode("utf-8"))
    print("media map   :", media)
    assert isinstance(media, dict), "media 必须是 JSON 对象"
    for idx, filename in media.items():
        assert idx.isdigit(), f"media 的键必须是编号，收到 {idx!r}"
        assert idx in names, f"media 声明了 {idx}，但 ZIP 里没有这个条目"
        assert filename not in names, f"{filename} 不该作为条目名出现，Anki 只认编号"
        assert z.getinfo(idx).file_size > 0, f"媒体 {idx} 是空文件"
    numbered = [n for n in names if n.isdigit()]
    assert len(numbered) == len(media), "编号条目数与 media 清单不一致"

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
            rl = c.execute("select count(*) from revlog").fetchone()[0]
            print("notes/cards :", n, k, "| revlog", rl)

            models = json.loads(c.execute("select models from col").fetchone()[0])
            print("models      :", [m["name"] for m in models.values()])
            used_mids = {r[0] for r in c.execute("select distinct mid from notes")}
            assert used_mids <= {int(x) for x in models}, "notes 引用了未声明的模型"
            for mid, mdl in models.items():
                flds = [f["name"] for f in mdl["flds"]]
                print(f"  {mdl['name']}: tmpl={len(mdl['tmpls'])} fields={len(flds)} req={mdl['req']}")
                assert len(mdl["tmpls"]) == 1, "每种题型应只有一个模板"
                assert "Audio" in flds, "缺少 Audio 字段"
                assert "ShowWord" not in flds, "ShowWord 开关字段已废弃"
                assert mdl["flds"][mdl["sortf"]]["name"] == "FrontWord", "sortf 必须指向 FrontWord"
                # req 里的字段下标必须真实存在
                for tmpl_ord, kind, idxs in mdl["req"]:
                    assert tmpl_ord < len(mdl["tmpls"]), "req 指向不存在的模板"
                    for i in idxs:
                        assert i < len(flds), f"req 字段下标 {i} 越界"

            decks = json.loads(c.execute("select decks from col").fetchone()[0])
            print("decks       :", [x["name"] for x in decks.values()])

            print("\nnotes by due:")
            q = (
                "select c.due, c.type, c.queue, c.ivl, c.left, c.data, n.mid, n.sfld, n.tags, n.flds, n.csum"
                " from notes n join cards c on c.nid = n.id order by c.due"
            )
            for due, ctype, queue, ivl, left, data, mid, sfld, tags, flds, csum in c.execute(q):
                fields = flds.split("\x1f")
                print(
                    f"  due={due} type={ctype} queue={queue} ivl={ivl} left={left}"
                    f" sfld={sfld!r} csum={csum}"
                )
                print(f"    tags={tags!r} data={data!r}")
                print(f"    front={fields[2][:50]!r} -> answer={fields[3]!r}")
                assert len(fields) == len(models[str(mid)]["flds"]), "字段数与模型不符"
                assert csum > 0, "csum 必须非零"
                # 卡状态与字段必须自洽
                if ctype == 0:
                    assert queue == 0, "新卡必须在 queue=0"
                    assert ivl == 0, "新卡没有间隔"
                elif ctype == 2:
                    assert queue == 2, "复习卡必须在 queue=2"
                    assert ivl >= 1, "复习卡间隔至少 1 天"
                    mem = json.loads(data)
                    assert mem.get("s", 0) > 0, "复习卡必须带 FSRS 稳定性"
                    assert 1 <= mem.get("d", 0) <= 10, "FSRS 难度必须在 [1,10]"
                    assert mem.get("lrt", 0) > 0, "复习卡必须记录上次复习时间"
                elif ctype in (1, 3):
                    assert queue == 1, "学习/重学卡必须在 queue=1"
                    assert due > 1_000_000_000, "学习卡的 due 必须是 unix 秒"
                    assert ivl == 0, "学习/重学卡不该有天数间隔"

            print("\nrevlog:")
            for rid, cid, ease, ivl, last_ivl, factor, rtime, rtype in c.execute(
                "select id, cid, ease, ivl, lastIvl, factor, time, type from revlog order by id"
            ):
                print(
                    f"  id={rid} cid={cid} ease={ease} ivl={ivl} lastIvl={last_ivl}"
                    f" factor={factor} time={rtime} type={rtype}"
                )
                assert 1 <= ease <= 4, "revlog.ease 必须是 1..4"
                # Anki 的 type 取自「作答前」的状态、ivl 取自「作答后」的状态，
                # 所以「学习卡毕业」是 type=0 配正数天数，不是 type=1。
                assert 0 <= rtype <= 2, "revlog.type 只能是 0 学习 / 1 复习 / 2 重学"
                assert ivl != 0, "revlog.ivl 不应为 0：正数=天，负数=秒"
                # factor：0=无 FSRS 难度；100..1100=FSRS 难度压缩；2500=SM-2 初始
                assert factor == 0 or 100 <= factor <= 1100 or factor == 2500, (
                    f"revlog.factor={factor} 不在合法范围"
                )
                # time 是「作答耗时（毫秒）」，Anki 自己封顶 60 秒；0 表示没记时间
                assert 0 <= rtime <= 60000, f"revlog.time={rtime} 超出 0..60000"
                assert c.execute("select 1 from cards where id = ?", (cid,)).fetchone(), "revlog 指向不存在的卡"

            guids = [r[0] for r in c.execute("select guid from notes")]
            assert len(guids) == len(set(guids)), "guid 重复"
            rids = [r[0] for r in c.execute("select id from revlog")]
            assert len(rids) == len(set(rids)), "revlog 主键重复"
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
