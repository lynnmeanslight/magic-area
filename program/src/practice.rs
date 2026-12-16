mod game;
// One scratch buffer per WASM instance. JS copies a snapshot in and the result out.
static mut DATA: [u8; 52] = [0; 52];
#[no_mangle]
pub extern "C" fn data() -> *mut u8 {
    core::ptr::addr_of_mut!(DATA).cast()
}
#[no_mangle]
pub extern "C" fn run(op: u8, len: usize) -> bool {
    let buf = unsafe { &mut *core::ptr::addr_of_mut!(DATA) };
    let (state, args) = buf.split_at_mut(43);
    let b: &mut game::Board = state.try_into().unwrap();
    match op {
        0 => {
            *b = game::initial();
            true
        }
        1 => game::roll(b, args[0], args[1]),
        2 if len <= 9 => game::play(b, &args[..len]),
        3 => game::bot(b),
        _ => false,
    }
}
