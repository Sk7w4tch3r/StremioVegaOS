package main

// #include <stdlib.h>
import "C"

import (
	"context"
	"encoding/json"
	"net"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/vishen/go-chromecast/application"
	"github.com/vishen/go-chromecast/dns"
)

// Use opaque discovery IDs, so a player action can address only a receiver
// returned by the most recent local discovery.
var devicesMu sync.Mutex
var devices = map[string]dns.CastEntry{}

type receiver struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

//export DiscoverReceivers
func DiscoverReceivers() *C.char {
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	entries, err := dns.DiscoverCastDNSEntries(ctx, nil)
	if err != nil {
		return C.CString("Error: Could not discover receivers on this network.")
	}
	found := map[string]dns.CastEntry{}
	items := []receiver{}
	for entry := range entries {
		if entry.UUID == "" || entry.DeviceName == "" || entry.AddrV4 == nil {
			continue
		}
		if _, exists := found[entry.UUID]; exists {
			continue
		}
		found[entry.UUID] = entry
		items = append(items, receiver{entry.UUID, entry.DeviceName})
	}
	devicesMu.Lock()
	devices = found
	devicesMu.Unlock()
	data, _ := json.Marshal(items)
	return C.CString(string(data))
}

//export CastVideo
func CastVideo(id, address *C.char, seconds C.int) *C.char {
	devicesMu.Lock()
	device, ok := devices[C.GoString(id)]
	devicesMu.Unlock()
	if !ok {
		return C.CString("Error: Discover the receiver again.")
	}
	source := C.GoString(address)
	u, err := url.Parse(source)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || strings.EqualFold(u.Hostname(), "localhost") || net.ParseIP(u.Hostname()).IsLoopback() {
		return C.CString("Error: This source cannot be opened by a remote receiver.")
	}
	mime := "video/mp4"
	switch {
	case strings.HasSuffix(strings.ToLower(u.Path), ".m3u8"):
		mime = "application/x-mpegURL"
	case strings.HasSuffix(strings.ToLower(u.Path), ".mpd"):
		mime = "application/dash+xml"
	case strings.HasSuffix(strings.ToLower(u.Path), ".webm"):
		mime = "video/webm"
	}
	app := application.NewApplication(application.WithCacheDisabled(true), application.WithConnectionRetries(1))
	if err := app.Start(device.GetAddr(), device.Port); err != nil {
		return C.CString("Error: Could not connect to the receiver.")
	}
	defer app.Close(false)
	if err := app.Load(source, int(seconds), mime, false, true, true); err != nil {
		return C.CString("Error: The receiver could not load this stream.")
	}
	for i := 0; i < 4; i++ {
		if app.Update() == nil {
			_, media, _ := app.Status()
			if media != nil && media.Media.ContentId == source && (media.PlayerState == "PLAYING" || media.PlayerState == "BUFFERING") {
				return C.CString("Playing on " + device.DeviceName)
			}
		}
		time.Sleep(400 * time.Millisecond)
	}
	return C.CString("Error: The receiver did not confirm playback.")
}
