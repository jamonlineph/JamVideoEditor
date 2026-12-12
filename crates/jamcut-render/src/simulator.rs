//! The iOS simulator's Metal, made to work with wgpu (simulator builds only).
//!
//! wgpu 31 runs a probe when it opens a Metal device: it makes an indirect command buffer and checks
//! that the GPU runs it. Apple's simulator device does not return `nil` for that, as Metal's API
//! allows, but aborts the process ("not supported in the simulator"). Here the simulator's device
//! class returns `nil` instead, which wgpu takes as "no indirect command buffers": multi-draws then
//! go one at a time, as on every GPU without them. Builds for devices do not have this module.
//! (Strict WebGPU compliance also skips the probe, but it hides the simulator's adapter.)
#![allow(unsafe_code)] // Objective-C runtime calls on Metal's simulator device class.

use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Imp, Sel};
use objc2::sel;
use std::sync::Once;

#[link(name = "Metal", kind = "framework")]
unsafe extern "C" {
    fn MTLCreateSystemDefaultDevice() -> *mut AnyObject;
}

/// The method's signature: the device, the selector, the descriptor, the maximum command count and
/// the resource options (both `NSUInteger`), returning a new object or `nil`.
type NewIndirectCommandBuffer =
    extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject, usize, usize) -> *mut AnyObject;

/// `-newIndirectCommandBufferWithDescriptor:maxCommandCount:options:` with none to give.
extern "C-unwind" fn no_indirect_command_buffer(
    _device: *mut AnyObject,
    _cmd: Sel,
    _descriptor: *mut AnyObject,
    _max_command_count: usize,
    _options: usize,
) -> *mut AnyObject {
    std::ptr::null_mut()
}

/// Makes the simulator's Metal device return `nil` for indirect command buffers. Runs once.
pub fn without_indirect_command_buffers() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| {
        // SAFETY: a plain Metal call. Its result follows the Create rule: `Retained` releases it.
        let Some(device) = (unsafe { Retained::from_raw(MTLCreateSystemDefaultDevice()) }) else {
            return;
        };
        let selector = sel!(newIndirectCommandBufferWithDescriptor:maxCommandCount:options:);
        let Some(method) = device.class().instance_method(selector) else {
            return;
        };
        let replacement: NewIndirectCommandBuffer = no_indirect_command_buffer;
        // SAFETY: the replacement has the method's signature (see `NewIndirectCommandBuffer`), and
        // `nil` is a valid result for a method of the `new` family.
        unsafe {
            method.set_implementation(std::mem::transmute::<NewIndirectCommandBuffer, Imp>(replacement));
        }
    });
}
