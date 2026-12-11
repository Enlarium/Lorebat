# Orientation and frames

## Orientation

- **Pole.** `axialTilt` leans the north pole from the orbit's normal. `tiltDirection` says which way: the true anomaly at which the body is at its northern summer solstice, where the north pole leans most toward what it orbits. The pole is cos(tilt)·n̂ − sin(tilt)·û(tiltDirection), with n̂ the orbit's normal and û(ν) the direction of true anomaly ν in the orbit plane. A central body has no tilt: its equator is the system's reference plane, so stored `axialTilt` and `tiltDirection` are ignored and the editor doesn't offer them. Without precession the pole is fixed in space.
- **Equinox.** The equator crosses the orbit plane along û(tiltDirection + 90°): the direction of the light at the northern spring equinox, which is the body's right ascension 0.
- **Rotation.** `primeMeridian` is the prime meridian's angle east of the equinox at the spin epoch, the orbit's `epoch` (or t = 0 without one). It turns once per sidereal period; a tilt above 90° makes the rotation retrograde. Both fields default to 0.

## Frames

Every position is first computed in its system's frame: the central body at the origin, z along the reference plane's normal. A planet's orbit lies in that frame; a moon's lies in its parent's equatorial frame (the spec measures its inclination from the parent's equator), so its offset is rotated by the parent's equatorial axes before it is added. The kernel's `frames.ts` places other frames at an instant, each an origin and three axes in that frame:

| Frame | Origin | Axes | Spherical coordinates |
|---|---|---|---|
| `system` | the central body | the reference plane, z up | — |
| `orbital` | a body | x to periapsis, z along the orbit's normal | — |
| `equatorial` | a body | x to the equinox, z to the north pole; inertial | right ascension, declination |
| `fixed` | a body | x to the prime meridian, z to the north pole; turning | longitude, latitude |
| `topocentric` | a place on a body (latitude, longitude, on its radius) | east, north, up | azimuth from north through east, altitude |

`pointIn` moves a point into a frame (translate, then rotate) and `pointOut` back; `directionIn` only rotates, for directions at infinity such as the light of other stars. A frame that needs a body's rotation can't be placed until its rotation is known.
