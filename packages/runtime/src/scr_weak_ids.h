/* scriptc runtime — weak id tables (the weak intrinsic library,
 * packages/intrinsics/weak.ts). Included by scr_runtime.h, which says where
 * new declarations go. */
#ifndef SCR_WEAK_IDS_H
#define SCR_WEAK_IDS_H

#include "scr_core.h"

/* ── weak id tables (scr_weak_ids.c) ──────────────────────────────────
 * A table finds an object by a number without holding a reference to it.
 * The classes whose instances a program enters in a table (and their
 * subclasses: llvm/classes.ts LlClassMeta.weakIds) call
 * scr_weak_ids_disposed as an instance is freed, by its last release or by
 * the cycle collector. That drops the object's entries and queues their
 * numbers; the program takes them from the queue when it asks, so a release
 * or a collection never runs program code.
 *
 * Tables belong to their thread and live as long as it does. A number is
 * never NaN, which scr_weak_ids_dead answers for an empty queue. */
double scr_weak_ids_open(void);
/* Enters `object` under `id`, replacing an entry of that number. */
void scr_weak_ids_hold(double table, double id, void *object);
/* The object under `id`, borrowed, or NULL. */
void *scr_weak_ids_find(double table, double id);
/* The number of an object that is gone, each once, or NaN. */
double scr_weak_ids_dead(double table);
double scr_weak_ids_size(double table);
void scr_weak_ids_disposed(void *object);

#endif
