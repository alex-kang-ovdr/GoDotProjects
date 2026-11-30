class_name HosSfxSynth
extends Node

## Pure-GDScript Procedural 16-bit PCM WAV Synthesizer (WebGL2 Single-Thread Safe, Zero External Audio Assets).
## Generates crisp MOBA ability, ping, fountain, and takedown audio streams at startup and manages a
## polyphony-capped player pool with deterministic stop_all() for zero audio bleed on reset.

const SAMPLE_RATE := 22050
const MAX_VOICES := 8

var sound_enabled: bool = true
var streams: Dictionary = {} # cue_id -> AudioStreamWAV
var play_count: int = 0
var last_cue: String = ""
var _players: Array[AudioStreamPlayer] = []
var _voice_cursor: int = 0


func _ready() -> void:
	_build_voice_pool()
	_synthesize_all_cues()


func _exit_tree() -> void:
	stop_all()
	streams.clear()


func _build_voice_pool() -> void:
	if not _players.is_empty():
		return
	for i in range(MAX_VOICES):
		var p := AudioStreamPlayer.new()
		p.name = "SfxVoice_%d" % i
		add_child(p)
		_players.append(p)


func _synthesize_all_cues() -> void:
	if not streams.is_empty():
		return
	streams["cast_fire"] = _make_sweep_noise(0.32, 320.0, 95.0, 0.42, 0.55)
	streams["cast_arcane"] = _make_fm_chime(0.30, 520.0, 880.0, 14.0, 0.45)
	streams["cast_slam"] = _make_sweep_noise(0.36, 175.0, 42.0, 0.65, 0.35)
	streams["cast_dash"] = _make_sweep_noise(0.22, 260.0, 980.0, 0.32, 0.45)
	streams["cast_heal"] = _make_chord(0.42, [523.25, 659.25, 783.99], 0.40)
	streams["cast_shield"] = _make_chord(0.34, [392.0, 587.33, 783.99], 0.38)
	streams["cast_heroic"] = _make_heroic_horn(0.55)
	streams["ping_alert"] = _make_two_tone(0.22, 880.0, 1174.66, 0.36)
	streams["ping_danger"] = _make_two_tone(0.26, 659.25, 440.0, 0.42)
	streams["hero_kill"] = _make_chord(0.48, [220.0, 329.63, 440.0, 659.25], 0.48)
	streams["fountain"] = _make_chord(0.38, [440.0, 554.37, 659.25, 880.0], 0.36)


func play_cue(cue_id: String, volume_db: float = -7.0, pitch_scale: float = 1.0) -> void:
	if not sound_enabled:
		return
	if streams.is_empty():
		_synthesize_all_cues()
	if _players.is_empty():
		_build_voice_pool()
	var st: AudioStreamWAV = streams.get(cue_id, streams.get("cast_arcane"))
	if st == null:
		return
	var p := _players[_voice_cursor % _players.size()]
	_voice_cursor += 1
	play_count += 1
	last_cue = cue_id
	p.stop()
	p.stream = st
	p.volume_db = volume_db
	p.pitch_scale = clampf(pitch_scale, 0.7, 1.4)
	# Godot's Dummy audio driver (used under --headless) does not run a mixer thread to reap
	# stopped AudioStreamPlayback instances; skip playback start only on Dummy driver.
	if AudioServer.get_driver_name() != "Dummy":
		p.play()


func stop_all() -> int:
	var stopped := 0
	for p in _players:
		if p.playing:
			stopped += 1
		p.stop()
		p.stream = null
	return stopped


func get_active_voice_count() -> int:
	var n := 0
	for p in _players:
		if p.playing:
			n += 1
	return n


func _pack_wav(samples: PackedFloat32Array) -> AudioStreamWAV:
	var data := PackedByteArray()
	data.resize(samples.size() * 2)
	for i in range(samples.size()):
		var v := int(clampf(samples[i], -1.0, 1.0) * 32767.0)
		data.encode_s16(i * 2, v)
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = SAMPLE_RATE
	wav.stereo = false
	wav.data = data
	return wav


func _make_sweep_noise(dur: float, f_start: float, f_end: float, gain: float, noise_mix: float) -> AudioStreamWAV:
	var n := int(dur * SAMPLE_RATE)
	var out := PackedFloat32Array()
	out.resize(n)
	var phase := 0.0
	var rng := RandomNumberGenerator.new()
	rng.seed = int(f_start * 100.0 + f_end)
	var lp := 0.0
	for i in range(n):
		var u := float(i) / float(max(1, n - 1))
		var env := pow(1.0 - u, 1.65) * minf(1.0, u * 25.0)
		var freq := lerpf(f_start, f_end, u)
		phase += TAU * freq / float(SAMPLE_RATE)
		var tone := sin(phase) * 0.7 + sin(phase * 2.0) * 0.3
		lp = lerpf(lp, rng.randf_range(-1.0, 1.0), 0.25)
		out[i] = (tone * (1.0 - noise_mix) + lp * noise_mix) * env * gain
	return _pack_wav(out)


func _make_fm_chime(dur: float, f0: float, f1: float, mod_hz: float, gain: float) -> AudioStreamWAV:
	var n := int(dur * SAMPLE_RATE)
	var out := PackedFloat32Array()
	out.resize(n)
	var phase := 0.0
	for i in range(n):
		var u := float(i) / float(max(1, n - 1))
		var t := float(i) / float(SAMPLE_RATE)
		var env := pow(1.0 - u, 1.4) * minf(1.0, u * 35.0)
		var freq := lerpf(f0, f1, u) + sin(TAU * mod_hz * t) * 42.0
		phase += TAU * freq / float(SAMPLE_RATE)
		out[i] = (sin(phase) * 0.75 + sin(phase * 1.5) * 0.25) * env * gain
	return _pack_wav(out)


func _make_chord(dur: float, freqs: Array, gain: float) -> AudioStreamWAV:
	var n := int(dur * SAMPLE_RATE)
	var out := PackedFloat32Array()
	out.resize(n)
	var inv := 1.0 / maxf(1.0, float(freqs.size()))
	for i in range(n):
		var u := float(i) / float(max(1, n - 1))
		var t := float(i) / float(SAMPLE_RATE)
		var env := pow(1.0 - u, 1.5) * minf(1.0, u * 30.0)
		var acc := 0.0
		for f in freqs:
			acc += sin(TAU * float(f) * t)
		out[i] = acc * inv * env * gain
	return _pack_wav(out)


func _make_two_tone(dur: float, f_a: float, f_b: float, gain: float) -> AudioStreamWAV:
	var n := int(dur * SAMPLE_RATE)
	var out := PackedFloat32Array()
	out.resize(n)
	var split := int(n * 0.45)
	for i in range(n):
		var u := float(i) / float(max(1, n - 1))
		var t := float(i) / float(SAMPLE_RATE)
		var f := f_a if i < split else f_b
		var env := pow(1.0 - u, 1.2) * minf(1.0, u * 40.0)
		out[i] = sin(TAU * f * t) * env * gain
	return _pack_wav(out)


func _make_heroic_horn(dur: float) -> AudioStreamWAV:
	var n := int(dur * SAMPLE_RATE)
	var out := PackedFloat32Array()
	out.resize(n)
	for i in range(n):
		var u := float(i) / float(max(1, n - 1))
		var t := float(i) / float(SAMPLE_RATE)
		var env := pow(1.0 - u, 1.1) * minf(1.0, u * 18.0)
		var sub := sin(TAU * lerpf(110.0, 82.4, u) * t) * 0.55
		var fifth := sin(TAU * 164.81 * t) * 0.30
		var high := sin(TAU * 329.63 * t) * 0.15 * (1.0 - u)
		out[i] = (sub + fifth + high) * env * 0.55
	return _pack_wav(out)
