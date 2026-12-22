## Desktop only. Freeze combat to compare pixels, but use the game's actual
## Family downloader, pack decoder, scene setup, labels and sound playback.
extends Node2D

const Pack := preload("res://game/content_pack.gd")
const Look := preload("res://game/ui/look.gd")
const Rng := preload("res://logic/core/rng.gd")
const Glue := preload("res://game/family_glue.gd")

class FrozenFight extends "res://game/fight/fight_screen.gd":
	var label := ""
	func _loop() -> void:
		pass
	func _outlined(font: Font, pos: Vector2, text: String, width: float, size: int) -> void:
		if pos.y == MONSTER_POS.y + NAME_GAP + 25:
			label = text
		super._outlined(font, pos, text, width, size)

var foes := {}
var output := ""
var profile := ""
var actor: FrozenFight
var received := {}


func _ready() -> void:
	output = OS.get_environment("TEST_OUTPUT")
	profile = OS.get_environment("TEST_PROFILE")
	foes = JSON.parse_string(OS.get_environment("TEST_NAMES"))
	var base := OS.get_environment("TEST_API")
	var child := OS.get_environment("TEST_CHILD")
	if not base.begins_with("http://127.0.0.1:") or not base.ends_with("/v1"):
		get_tree().quit(2)
		return
	Family.set_process(false)
	Family.base_url = base
	var hooks := Glue.hooks(OS.get_environment("TEST_DEVICE"), Callable(), Callable())
	var receive: Callable = hooks.receive_content
	hooks.receive_content = func(reply: Dictionary):
		received = reply
		receive.call(reply)
	hooks.active_profile = func(): return profile
	hooks.roster = func(): return [{"id": profile, "guest": false}]
	hooks.keep_log_after = Callable()
	Family.configure(hooks)
	Family.adopt_pairing({"device_token": OS.get_environment("TEST_TOKEN"), "family": "test"})
	Family.state.map[profile] = child
	await capture("before")
	if not await Family.sync_once() or Family.child_of(profile) != child or not Family.is_paired() or not received.get("active") is Dictionary:
		get_tree().quit(3)
		return
	await capture("approved")
	# Browser automation restores via the owner UI while this process is live.
	FileAccess.open("res://approved.flag", FileAccess.WRITE).close()
	while not FileAccess.file_exists("res://restored.flag"):
		await get_tree().process_frame
	received = {}
	if not await Family.sync_once() or not Family.is_paired() or Family.child_of(profile) != child or received != {"active": null}:
		get_tree().quit(4)
		return
	await capture("restored")
	Family.unlink()
	get_tree().quit()


func capture(stage: String) -> void:
	for foe in foes:
		if actor:
			actor.free()
		actor = FrozenFight.new()
		actor.save = {"owned": ["fox", "sword"], "hero": "fox", "weapon": "sword"}
		Look.apply(actor.save)
		actor.setup(Rng.new(78), 1, foe)
		add_child(actor)
		actor.set_process(false)
		await get_tree().process_frame
		await RenderingServer.frame_post_draw
		var prefix: String = output + "-" + foe
		var approved := stage == "approved"
		if actor.label.is_empty() or (actor.label == foes[foe]) != approved or actor.fight.monster_id != foe:
			get_tree().quit(5)
			return
		if get_viewport().get_texture().get_image().save_png(prefix + "-" + stage + ".png") != OK:
			get_tree().quit(6)
			return
		for cue in Pack.CUES:
			if not approved:
				if Pack.sound(foe, cue) != null:
					get_tree().quit(7)
					return
				continue
			# Run the game's combat callbacks after capturing the stable frame.
			# The appearance cue runs when the scene enters the tree.
			match cue:
				"attack":
					actor.fight.hero_hearts -= 1
					await actor._hit()
				"hit":
					actor.fight.monster_hearts -= 1
					await actor._bash()
				"defeat":
					actor.fight.monster_hearts = 0
					await actor._monster_collapse()
			var player := Pack._player
			if not is_instance_valid(player) or player.stream != Pack.sound(foe, cue):
				get_tree().quit(8)
				return
			var wav := player.stream as AudioStreamWAV
			if wav == null or wav.save_to_wav(prefix + "-godot-" + cue + ".wav") != OK:
				get_tree().quit(9)
				return
